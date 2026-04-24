import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { BitbucketApiClient } from '../utils/api-client.js';
import { DiffParser } from '../utils/diff-parser.js';
import {
  isCompareCommitsArgs,
  isListCommitsArgs,
  isGetCommitArgs,
} from '../types/guards.js';
import { formatCloudCommit, formatServerCommit } from '../utils/formatters.js';

const CLOUD_ONLY = (tool: string) => `${tool} is only available for Bitbucket Cloud.`;

export class CommitHandlers {
  constructor(private apiClient: BitbucketApiClient) {}

  async handleCompareCommits(args: any) {
    if (!isCompareCommitsArgs(args)) {
      throw new McpError(ErrorCode.InvalidParams, 'Invalid arguments for compare_commits');
    }
    if (this.apiClient.getIsServer()) {
      return {
        content: [{ type: 'text', text: CLOUD_ONLY('compare_commits') }],
        isError: true,
      };
    }

    const {
      workspace,
      repository,
      from,
      to,
      context_lines = 3,
      include_patterns,
      exclude_patterns,
      file_path,
    } = args;

    // Bitbucket Cloud diff spec format: {to}..{from} — `to` first per API docs
    const spec = `${to}..${from}`;

    try {
      // 1) Get commit list between the two refs
      let commits: any[] = [];
      try {
        const commitsResp = await this.apiClient.makeRequest<any>(
          'get',
          `/repositories/${workspace}/${repository}/commits`,
          undefined,
          { params: { include: to, exclude: from, pagelen: 100 } }
        );
        commits = (commitsResp.values || []).map(formatCloudCommit);
      } catch {
        // If commits call fails (e.g. merge-base issues), continue with diff-only output
        commits = [];
      }

      // 2) Get diff text
      const diffText = await this.apiClient.getFollowingRedirects<string>(
        `/repositories/${workspace}/${repository}/diff/${encodeURIComponent(spec)}`,
        {
          params: { context: context_lines },
          responseType: 'text',
        }
      );

      const diffString = typeof diffText === 'string' ? diffText : String(diffText);
      const parser = new DiffParser();
      const sections = parser.parseDiffIntoSections(diffString);
      const filtered = parser.filterSections(sections, {
        includePatterns: include_patterns,
        excludePatterns: exclude_patterns,
        filePath: file_path,
      });
      const reconstructed = parser.reconstructDiff(filtered.sections);

      const files = filtered.sections.map(s => ({
        file_path: s.filePath,
        old_path: s.oldPath,
        is_new: s.isNew,
        is_deleted: s.isDeleted,
        is_renamed: s.isRenamed,
        is_binary: s.isBinary,
      }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                from,
                to,
                commit_count: commits.length,
                commits,
                file_count: files.length,
                files,
                diff: reconstructed,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (error) {
      return this.apiClient.handleApiError(
        error,
        `comparing ${from}..${to} in ${workspace}/${repository}`
      );
    }
  }

  async handleListCommits(args: any) {
    if (!isListCommitsArgs(args)) {
      throw new McpError(ErrorCode.InvalidParams, 'Invalid arguments for list_commits');
    }

    const { workspace, repository, branch, include, exclude, limit = 25, start = 0 } = args;
    const isServer = this.apiClient.getIsServer();

    try {
      if (isServer) {
        const apiPath = `/rest/api/1.0/projects/${workspace}/repos/${repository}/commits`;
        const params: any = { limit, start };
        if (branch) params.until = branch;
        const response = await this.apiClient.makeRequest<any>('get', apiPath, undefined, {
          params,
        });
        const commits = (response.values || []).map(formatServerCommit);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  commits,
                  total_count: response.size ?? commits.length,
                  start,
                  limit,
                  has_more: !response.isLastPage,
                  next_start: response.nextPageStart ?? null,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      // Cloud
      const apiPath = `/repositories/${workspace}/${repository}/commits`;
      const params: any = {
        pagelen: limit,
        page: Math.floor(start / limit) + 1,
      };
      if (include && include.length > 0) params.include = include;
      if (exclude && exclude.length > 0) params.exclude = exclude;
      if (branch && !include) params.include = branch;

      const response = await this.apiClient.makeRequest<any>('get', apiPath, undefined, {
        params,
        paramsSerializer: (p: any) => {
          const parts: string[] = [];
          for (const [k, v] of Object.entries(p)) {
            if (Array.isArray(v)) {
              for (const item of v) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(item))}`);
            } else if (v !== undefined && v !== null) {
              parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
            }
          }
          return parts.join('&');
        },
      });

      const commits = (response.values || []).map(formatCloudCommit);
      const hasMore = !!response.next;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                commits,
                total_count: response.size ?? commits.length,
                start,
                limit,
                has_more: hasMore,
                next_start: hasMore ? start + limit : null,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (error) {
      return this.apiClient.handleApiError(
        error,
        `listing commits in ${workspace}/${repository}`
      );
    }
  }

  async handleGetCommit(args: any) {
    if (!isGetCommitArgs(args)) {
      throw new McpError(ErrorCode.InvalidParams, 'Invalid arguments for get_commit');
    }

    const { workspace, repository, commit } = args;
    const isServer = this.apiClient.getIsServer();

    try {
      const apiPath = isServer
        ? `/rest/api/1.0/projects/${workspace}/repos/${repository}/commits/${commit}`
        : `/repositories/${workspace}/${repository}/commit/${commit}`;
      const data = await this.apiClient.makeRequest<any>('get', apiPath);
      const formatted = isServer ? formatServerCommit(data) : formatCloudCommit(data);
      return {
        content: [{ type: 'text', text: JSON.stringify(formatted, null, 2) }],
      };
    } catch (error) {
      return this.apiClient.handleApiError(
        error,
        `getting commit ${commit} in ${workspace}/${repository}`
      );
    }
  }
}
