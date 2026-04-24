import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { BitbucketApiClient } from '../utils/api-client.js';
import { isCreateTagArgs } from '../types/guards.js';

function formatTag(t: any): any {
  return {
    name: t.name,
    target_hash: t.target?.hash,
    target_message: t.target?.message,
    message: t.message,
    tagger: t.tagger?.raw,
    date: t.date,
    type: t.type,
  };
}

export class TagHandlers {
  constructor(private apiClient: BitbucketApiClient) {}

  async handleCreateTag(args: any) {
    if (!isCreateTagArgs(args)) {
      throw new McpError(ErrorCode.InvalidParams, 'Invalid arguments for create_tag');
    }

    const { workspace, repository, tag_name, commit, message } = args;
    const isServer = this.apiClient.getIsServer();

    try {
      if (isServer) {
        const apiPath = `/rest/api/1.0/projects/${workspace}/repos/${repository}/tags`;
        const body: any = {
          name: tag_name,
          startPoint: commit,
          message: message || '',
        };
        const tag = await this.apiClient.makeRequest<any>('post', apiPath, body);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  name: tag.displayId || tag.id,
                  target_hash: tag.latestCommit,
                  message: tag.message,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      // Bitbucket Cloud
      const apiPath = `/repositories/${workspace}/${repository}/refs/tags`;
      const body: any = {
        name: tag_name,
        target: { hash: commit },
      };
      if (message) body.message = message;

      const tag = await this.apiClient.makeRequest<any>('post', apiPath, body);
      return {
        content: [{ type: 'text', text: JSON.stringify(formatTag(tag), null, 2) }],
      };
    } catch (error) {
      return this.apiClient.handleApiError(
        error,
        `creating tag ${tag_name} in ${workspace}/${repository}`
      );
    }
  }
}
