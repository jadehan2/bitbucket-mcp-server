import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { BitbucketApiClient } from '../utils/api-client.js';
import {
  isTriggerPipelineArgs,
  isListPipelinesArgs,
  isGetPipelineArgs,
  isGetPipelineLogsArgs,
} from '../types/guards.js';

const CLOUD_ONLY = 'Pipelines API is only available for Bitbucket Cloud.';

function formatPipeline(p: any): any {
  return {
    uuid: p.uuid,
    build_number: p.build_number,
    state: p.state?.name,
    result: p.state?.result?.name,
    stage: p.state?.stage?.name,
    trigger_type: p.trigger?.type,
    target_ref_type: p.target?.ref_type,
    target_ref_name: p.target?.ref_name,
    target_commit: p.target?.commit?.hash,
    selector_type: p.target?.selector?.type,
    selector_pattern: p.target?.selector?.pattern,
    creator: p.creator?.display_name,
    created_on: p.created_on,
    completed_on: p.completed_on,
    duration_seconds: p.duration_in_seconds,
    build_seconds_used: p.build_seconds_used,
  };
}

function formatStep(s: any): any {
  return {
    uuid: s.uuid,
    name: s.name,
    state: s.state?.name,
    result: s.state?.result?.name,
    started_on: s.started_on,
    completed_on: s.completed_on,
    duration_seconds: s.duration_in_seconds,
  };
}

export class PipelineHandlers {
  constructor(private apiClient: BitbucketApiClient) {}

  async handleTriggerPipeline(args: any) {
    if (!isTriggerPipelineArgs(args)) {
      throw new McpError(ErrorCode.InvalidParams, 'Invalid arguments for trigger_pipeline');
    }
    if (this.apiClient.getIsServer()) {
      return {
        content: [{ type: 'text', text: CLOUD_ONLY }],
        isError: true,
      };
    }

    const { workspace, repository, branch, commit, tag, pipeline_name, variables } = args;

    // Exactly one of branch/commit/tag is required (commit can accompany branch)
    if (!branch && !commit && !tag) {
      throw new McpError(
        ErrorCode.InvalidParams,
        'Must provide at least one of: branch, commit, or tag'
      );
    }

    // Build target object based on inputs
    let target: any;
    if (tag) {
      target = { type: 'pipeline_ref_target', ref_type: 'tag', ref_name: tag };
    } else if (branch && commit) {
      target = {
        type: 'pipeline_commit_target',
        commit: { type: 'commit', hash: commit },
        ref_type: 'branch',
        ref_name: branch,
      };
    } else if (branch) {
      target = { type: 'pipeline_ref_target', ref_type: 'branch', ref_name: branch };
    } else if (commit) {
      target = { type: 'pipeline_commit_target', commit: { type: 'commit', hash: commit } };
    }

    if (pipeline_name) {
      target.selector = { type: 'custom', pattern: pipeline_name };
    }

    const body: any = { target };
    if (variables && variables.length > 0) {
      body.variables = variables.map(v => ({
        key: v.key,
        value: v.value,
        secured: v.secured ?? false,
      }));
    }

    try {
      const apiPath = `/repositories/${workspace}/${repository}/pipelines/`;
      const pipeline = await this.apiClient.makeRequest<any>('post', apiPath, body);
      return {
        content: [{ type: 'text', text: JSON.stringify(formatPipeline(pipeline), null, 2) }],
      };
    } catch (error) {
      return this.apiClient.handleApiError(
        error,
        `triggering pipeline for ${workspace}/${repository}`
      );
    }
  }

  async handleListPipelines(args: any) {
    if (!isListPipelinesArgs(args)) {
      throw new McpError(ErrorCode.InvalidParams, 'Invalid arguments for list_pipelines');
    }
    if (this.apiClient.getIsServer()) {
      return {
        content: [{ type: 'text', text: CLOUD_ONLY }],
        isError: true,
      };
    }

    const {
      workspace,
      repository,
      status,
      target_branch,
      trigger_type,
      sort = '-created_on',
      limit = 25,
      start = 0,
    } = args;

    const params: any = {
      pagelen: limit,
      page: Math.floor(start / limit) + 1,
      sort,
    };

    // Bitbucket supports simple query filter
    const query: string[] = [];
    if (status) query.push(`state.name="${status}"`);
    if (target_branch) query.push(`target.ref_name="${target_branch}"`);
    if (trigger_type) query.push(`trigger.type="${trigger_type}"`);
    if (query.length > 0) params.q = query.join(' AND ');

    try {
      const apiPath = `/repositories/${workspace}/${repository}/pipelines/`;
      const response = await this.apiClient.makeRequest<any>('get', apiPath, undefined, { params });

      const pipelines = (response.values || []).map(formatPipeline);
      const hasMore = !!response.next;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                pipelines,
                total_count: response.size ?? pipelines.length,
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
        `listing pipelines for ${workspace}/${repository}`
      );
    }
  }

  async handleGetPipeline(args: any) {
    if (!isGetPipelineArgs(args)) {
      throw new McpError(ErrorCode.InvalidParams, 'Invalid arguments for get_pipeline');
    }
    if (this.apiClient.getIsServer()) {
      return {
        content: [{ type: 'text', text: CLOUD_ONLY }],
        isError: true,
      };
    }

    const { workspace, repository, pipeline_uuid, include_steps = true } = args;
    // Pipeline UUIDs in URLs need braces
    const uuid = pipeline_uuid.startsWith('{') ? pipeline_uuid : `{${pipeline_uuid}}`;

    try {
      const pipelinePath = `/repositories/${workspace}/${repository}/pipelines/${uuid}`;
      const pipeline = await this.apiClient.makeRequest<any>('get', pipelinePath);
      const result: any = formatPipeline(pipeline);

      if (include_steps) {
        try {
          const stepsPath = `${pipelinePath}/steps/`;
          const stepsResp = await this.apiClient.makeRequest<any>('get', stepsPath, undefined, {
            params: { pagelen: 50 },
          });
          result.steps = (stepsResp.values || []).map(formatStep);
        } catch {
          result.steps = [];
        }
      }

      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    } catch (error) {
      return this.apiClient.handleApiError(
        error,
        `getting pipeline ${pipeline_uuid} in ${workspace}/${repository}`
      );
    }
  }

  async handleGetPipelineLogs(args: any) {
    if (!isGetPipelineLogsArgs(args)) {
      throw new McpError(ErrorCode.InvalidParams, 'Invalid arguments for get_pipeline_logs');
    }
    if (this.apiClient.getIsServer()) {
      return {
        content: [{ type: 'text', text: CLOUD_ONLY }],
        isError: true,
      };
    }

    const { workspace, repository, pipeline_uuid, step_uuid, max_bytes = 200_000 } = args;
    const pUuid = pipeline_uuid.startsWith('{') ? pipeline_uuid : `{${pipeline_uuid}}`;
    const sUuid = step_uuid.startsWith('{') ? step_uuid : `{${step_uuid}}`;

    try {
      const apiPath = `/repositories/${workspace}/${repository}/pipelines/${pUuid}/steps/${sUuid}/log`;
      // Log endpoint returns text/plain; axios treats as string
      const data = await this.apiClient.makeRequest<any>('get', apiPath, undefined, {
        responseType: 'text',
      });
      const logText = typeof data === 'string' ? data : JSON.stringify(data);
      const truncated = logText.length > max_bytes;
      const output = truncated ? logText.slice(-max_bytes) : logText;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                pipeline_uuid: pUuid,
                step_uuid: sUuid,
                size: logText.length,
                truncated,
                log: output,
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
        `getting pipeline logs for ${workspace}/${repository} ${pipeline_uuid}/${step_uuid}`
      );
    }
  }
}
