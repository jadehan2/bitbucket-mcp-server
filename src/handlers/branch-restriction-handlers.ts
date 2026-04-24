import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { BitbucketApiClient } from '../utils/api-client.js';
import { isCreateBranchRestrictionArgs } from '../types/guards.js';

const CLOUD_ONLY = 'Branch restrictions API is only available for Bitbucket Cloud.';

export class BranchRestrictionHandlers {
  constructor(private apiClient: BitbucketApiClient) {}

  async handleCreateBranchRestriction(args: any) {
    if (!isCreateBranchRestrictionArgs(args)) {
      throw new McpError(
        ErrorCode.InvalidParams,
        'Invalid arguments for create_branch_restriction'
      );
    }
    if (this.apiClient.getIsServer()) {
      return {
        content: [{ type: 'text', text: CLOUD_ONLY }],
        isError: true,
      };
    }

    const { workspace, repository, kind, pattern, users, groups, value } = args;

    const body: any = {
      kind,
      pattern,
      branch_match_kind: 'glob',
    };
    if (users && users.length > 0) {
      body.users = users.map(u => ({ uuid: u.startsWith('{') ? u : `{${u}}` }));
    }
    if (groups && groups.length > 0) {
      body.groups = groups.map(g => ({ slug: g }));
    }
    if (value !== undefined) {
      body.value = value;
    }

    try {
      const apiPath = `/repositories/${workspace}/${repository}/branch-restrictions`;
      const restriction = await this.apiClient.makeRequest<any>('post', apiPath, body);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                id: restriction.id,
                kind: restriction.kind,
                pattern: restriction.pattern,
                branch_match_kind: restriction.branch_match_kind,
                users: (restriction.users || []).map((u: any) => ({
                  name: u.display_name,
                  uuid: u.uuid,
                })),
                groups: (restriction.groups || []).map((g: any) => ({
                  name: g.name,
                  slug: g.slug,
                })),
                value: restriction.value,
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
        `creating branch restriction ${kind}:${pattern} in ${workspace}/${repository}`
      );
    }
  }
}
