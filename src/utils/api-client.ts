import axios, { AxiosInstance, AxiosError } from 'axios';
import { BitbucketServerBuildSummary } from '../types/bitbucket.js';

export interface ApiError {
  status?: number;
  message: string;
  isAxiosError: boolean;
  originalError?: AxiosError;
}

export class BitbucketApiClient {
  private axiosInstance: AxiosInstance;
  private isServer: boolean;
  private defaultBranchCache: Map<string, string> = new Map();

  constructor(
    baseURL: string,
    username: string,
    password?: string,
    token?: string
  ) {
    this.isServer = !!token;
    
    const axiosConfig: any = {
      baseURL,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    // Use token auth for Bitbucket Server, basic auth for Cloud
    if (token) {
      // Bitbucket Server uses Bearer token
      axiosConfig.headers['Authorization'] = `Bearer ${token}`;
    } else {
      // Bitbucket Cloud uses basic auth with app password
      axiosConfig.auth = {
        username,
        password,
      };
    }

    this.axiosInstance = axios.create(axiosConfig);
  }

  async makeRequest<T>(
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    data?: any,
    config?: any
  ): Promise<T> {
    try {
      let response;
      if (method === 'get') {
        // For GET, config is the second parameter
        response = await this.axiosInstance[method](path, config || {});
      } else if (method === 'delete') {
        // For DELETE, we might need to pass data in config
        if (data) {
          response = await this.axiosInstance[method](path, { ...config, data });
        } else {
          response = await this.axiosInstance[method](path, config || {});
        }
      } else {
        // For POST and PUT, data is second, config is third
        response = await this.axiosInstance[method](path, data, config);
      }
      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const message = error.response?.data?.errors?.[0]?.message || 
                       error.response?.data?.error?.message || 
                       error.response?.data?.message ||
                       error.message;

        throw {
          status,
          message,
          isAxiosError: true,
          originalError: error
        } as ApiError;
      }
      throw error;
    }
  }

  handleApiError(error: any, context: string) {
    if (error.isAxiosError) {
      const { status, message } = error as ApiError;

      if (status === 404) {
        return {
          content: [
            {
              type: 'text',
              text: `Not found: ${context}`,
            },
          ],
          isError: true,
        };
      } else if (status === 401) {
        return {
          content: [
            {
              type: 'text',
              text: `Authentication failed. Please check your ${this.isServer ? 'BITBUCKET_TOKEN' : 'BITBUCKET_USERNAME and BITBUCKET_APP_PASSWORD'}`,
            },
          ],
          isError: true,
        };
      } else if (status === 403) {
        return {
          content: [
            {
              type: 'text',
              text: `Permission denied: ${context}. Ensure your credentials have the necessary permissions.`,
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: `Bitbucket API error: ${message}`,
          },
        ],
        isError: true,
      };
    }
    throw error;
  }

  getIsServer(): boolean {
    return this.isServer;
  }

  /**
   * Get the default branch name for a Cloud repository.
   * Cached per workspace/repository pair.
   */
  async getDefaultBranch(workspace: string, repository: string): Promise<string> {
    const cacheKey = `${workspace}/${repository}`;
    const cached = this.defaultBranchCache.get(cacheKey);
    if (cached) return cached;

    try {
      const repo = await this.makeRequest<any>('get', `/repositories/${workspace}/${repository}`);
      const branch = repo.mainbranch?.name || 'main';
      this.defaultBranchCache.set(cacheKey, branch);
      return branch;
    } catch {
      return 'main';
    }
  }

  /**
   * GET request that follows redirects while preserving auth headers.
   * Bitbucket Cloud returns 302 for some endpoints (e.g. PR diff).
   */
  async getFollowingRedirects<T>(path: string, config?: any): Promise<T> {
    const mergedConfig = {
      ...config,
      maxRedirects: 0,
      validateStatus: (status: number) => status >= 200 && status < 400,
    };

    try {
      const response = await this.axiosInstance.get(path, mergedConfig);
      if (response.status >= 300 && response.status < 400 && response.headers.location) {
        // Follow redirect manually, preserving auth
        const redirectResponse = await this.axiosInstance.get(response.headers.location, {
          ...config,
          baseURL: '', // Location header is absolute URL
        });
        return redirectResponse.data;
      }
      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status && error.response.status >= 300 && error.response.status < 400 && error.response.headers.location) {
        // Axios may throw on 3xx when maxRedirects: 0
        const redirectResponse = await this.axiosInstance.get(error.response.headers.location, {
          ...config,
          baseURL: '', // Location header is absolute URL
        });
        return redirectResponse.data;
      }
      // Re-throw as ApiError for consistent error handling
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const message = error.response?.data?.errors?.[0]?.message ||
                       error.response?.data?.error?.message ||
                       error.response?.data?.message ||
                       error.message;
        throw { status, message, isAxiosError: true, originalError: error } as ApiError;
      }
      throw error;
    }
  }

  async getBuildSummaries(
    workspace: string,
    repository: string,
    commitIds: string[]
  ): Promise<BitbucketServerBuildSummary> {
    if (!this.isServer) {
      // Build summaries only available for Bitbucket Server
      return {};
    }

    if (commitIds.length === 0) {
      return {};
    }

    try {
      // Build query string with multiple commitId parameters
      const apiPath = `/rest/ui/latest/projects/${workspace}/repos/${repository}/build-summaries`;

      // Create params with custom serializer for multiple commitId parameters
      const response = await this.makeRequest<BitbucketServerBuildSummary>(
        'get',
        apiPath,
        undefined,
        {
          params: { commitId: commitIds },
          paramsSerializer: (params: any) => {
            // Custom serializer to create multiple commitId= parameters
            if (params.commitId && Array.isArray(params.commitId)) {
              return params.commitId.map((id: string) => `commitId=${encodeURIComponent(id)}`).join('&');
            }
            return '';
          }
        }
      );

      return response;
    } catch (error) {
      // If build-summaries endpoint fails, return empty object (graceful degradation)
      console.error('Failed to fetch build summaries:', error);
      return {};
    }
  }
}
