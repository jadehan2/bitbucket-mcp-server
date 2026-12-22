export type ToolGroup =
  | 'pr_core'
  | 'pr_comments'
  | 'pr_review'
  | 'pr_tasks'
  | 'commits'
  | 'branches'
  | 'files'
  | 'search'
  | 'discovery'
  | 'pipelines'
  | 'tags'
  | 'restrictions';

export type ToolAvailability = 'both' | 'server_only';

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: object;
  group: ToolGroup;
  availability: ToolAvailability;
}

// Shared parameter definitions — reused across tools to avoid repetition
const W = { type: 'string', description: 'Cloud: workspace slug (e.g., my-workspace). Server: project key (e.g., PROJ)' };
const R = { type: 'string', description: 'Repository slug (e.g., my-repo)' };
const PRID = { type: 'number', description: 'Pull request ID' };
const TASK_ID = { type: 'number', description: 'Task ID' };
const LIMIT = { type: 'number', description: 'Max results to return (default: 25)' };
const START = { type: 'number', description: 'Pagination start index (default: 0)' };
const BRANCH = { type: 'string', description: 'Branch name (default: default branch)' };

export const toolDefinitions: ToolDefinition[] = [

  // ── PR_CORE ────────────────────────────────────────────────────────────────
  {
    name: 'get_pull_request',
    description: 'Get full details of a pull request including active comments, file changes, reviewer status, and merge commit information',
    group: 'pr_core',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: { workspace: W, repository: R, pull_request_id: PRID },
      required: ['workspace', 'repository', 'pull_request_id'],
    },
  },
  {
    name: 'list_pull_requests',
    description: 'List pull requests for a repository with optional filters',
    group: 'pr_core',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        state: {
          type: 'string',
          description: 'Filter by state: OPEN, MERGED, DECLINED, ALL (default: OPEN)',
          enum: ['OPEN', 'MERGED', 'DECLINED', 'ALL'],
        },
        author: { type: 'string', description: 'Filter by author username (optional)' },
        limit: LIMIT,
        start: START,
      },
      required: ['workspace', 'repository'],
    },
  },
  {
    name: 'create_pull_request',
    description: 'Create a new pull request',
    group: 'pr_core',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        title: { type: 'string', description: 'Pull request title' },
        source_branch: { type: 'string', description: 'Source branch name' },
        destination_branch: { type: 'string', description: 'Destination branch (e.g., main)' },
        description: { type: 'string', description: 'Pull request description (optional)' },
        reviewers: {
          type: 'array',
          items: { type: 'string' },
          description: 'Reviewers (optional). Bitbucket Cloud: UUID (preferred, with or without braces) or account_id only. Bitbucket Server: username.',
        },
        close_source_branch: {
          type: 'boolean',
          description: 'Close source branch after merge (optional, default: false)',
        },
      },
      required: ['workspace', 'repository', 'title', 'source_branch', 'destination_branch'],
    },
  },
  {
    name: 'update_pull_request',
    description: 'Update an existing pull request. Existing reviewers and their approval status are preserved when not explicitly updating the reviewer list.',
    group: 'pr_core',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        title: { type: 'string', description: 'New title (optional)' },
        description: { type: 'string', description: 'New description (optional)' },
        destination_branch: { type: 'string', description: 'New destination branch (optional)' },
        reviewers: {
          type: 'array',
          items: { type: 'string' },
          description: 'New reviewer list. Bitbucket Cloud: UUID (preferred, with or without braces) or account_id only. Bitbucket Server: username. Replaces existing reviewers but preserves approval status. Omit to keep existing reviewers (optional)',
        },
      },
      required: ['workspace', 'repository', 'pull_request_id'],
    },
  },
  {
    name: 'merge_pull_request',
    description: 'Merge a pull request',
    group: 'pr_core',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        merge_strategy: {
          type: 'string',
          description: 'Merge strategy (optional). Cloud default when omitted: merge_commit. Server ignores this field. Hyphenated legacy values (merge-commit, fast-forward) are converted to underscores.',
          enum: ['merge_commit', 'squash', 'fast_forward', 'squash_fast_forward', 'rebase_fast_forward', 'rebase_merge'],
        },
        close_source_branch: { type: 'boolean', description: 'Close source branch after merge (optional)' },
        commit_message: { type: 'string', description: 'Custom merge commit message (optional)' },
      },
      required: ['workspace', 'repository', 'pull_request_id'],
    },
  },
  {
    name: 'decline_pull_request',
    description: 'Decline/reject a pull request',
    group: 'pr_core',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        comment: { type: 'string', description: 'Reason for declining (optional)' },
      },
      required: ['workspace', 'repository', 'pull_request_id'],
    },
  },

  // ── PR_COMMENTS ───────────────────────────────────────────────────────────
  {
    name: 'add_comment',
    description: 'Add a comment to a pull request. Supports general comments, threaded replies, inline comments on specific lines, and code suggestions. Use file_path + line_number for inline comments, or file_path + code_snippet to auto-detect the line (code_snippet without file_path is ignored and a general comment is posted).',
    group: 'pr_comments',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        comment_text: { type: 'string', description: 'Comment text. For suggestions, this is the explanation before the code block.' },
        parent_comment_id: { type: 'number', description: 'Comment ID to reply to (optional)' },
        file_path: { type: 'string', description: 'File path for inline comment, e.g. "src/index.ts" (optional)' },
        line_number: { type: 'number', description: 'Line number in the file. Use with file_path. Provide this OR code_snippet (optional)' },
        line_type: {
          type: 'string',
          description: 'Line type: ADDED (green), REMOVED (red), CONTEXT (unchanged). Default: CONTEXT',
          enum: ['ADDED', 'REMOVED', 'CONTEXT'],
        },
        suggestion: { type: 'string', description: 'Replacement code for a suggestion block. Requires file_path and line_number (optional)' },
        suggestion_end_line: { type: 'number', description: 'Last line to replace for multi-line suggestions (optional)' },
        code_snippet: { type: 'string', description: 'Exact code text from the diff to auto-detect line number. Requires file_path. Must match exactly including whitespace (optional)' },
        search_context: {
          type: 'object',
          properties: {
            before: { type: 'array', items: { type: 'string' }, description: 'Lines before the target to disambiguate' },
            after: { type: 'array', items: { type: 'string' }, description: 'Lines after the target to disambiguate' },
          },
          description: 'Context lines to disambiguate when code_snippet appears multiple times (optional)',
        },
        match_strategy: {
          type: 'string',
          enum: ['strict', 'best'],
          description: 'How to handle multiple code_snippet matches. "strict": error with all matches. "best": auto-pick highest confidence. Default: strict',
        },
      },
      required: ['workspace', 'repository', 'pull_request_id', 'comment_text'],
    },
  },
  {
    name: 'delete_comment',
    description: 'Delete a comment from a pull request. Comments with replies cannot be deleted.',
    group: 'pr_comments',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        comment_id: { type: 'number', description: 'Comment ID to delete' },
      },
      required: ['workspace', 'repository', 'pull_request_id', 'comment_id'],
    },
  },

  // ── PR_REVIEW ─────────────────────────────────────────────────────────────
  {
    name: 'get_pull_request_diff',
    description: 'Get the diff for a pull request. Cloud: returns the raw unified diff text as `diff` (no per-line fields). Server: structured line-by-line information where each line has source_line, destination_line, type (ADDED/REMOVED/CONTEXT), and content; for inline comments use destination_line + ADDED/CONTEXT, or source_line + REMOVED.',
    group: 'pr_review',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        context_lines: { type: 'number', description: 'Context lines around changes (default: 3)' },
        include_patterns: {
          type: 'array',
          items: { type: 'string' },
          description: 'Glob patterns to include, e.g. ["*.ts", "src/**/*.js"] (optional)',
        },
        exclude_patterns: {
          type: 'array',
          items: { type: 'string' },
          description: 'Glob patterns to exclude, e.g. ["*.lock", "*.svg"] (optional)',
        },
        file_path: { type: 'string', description: 'Get diff for a specific file only, e.g. "src/index.ts" (optional)' },
      },
      required: ['workspace', 'repository', 'pull_request_id'],
    },
  },
  {
    name: 'set_pr_approval',
    description: 'Approve or remove approval from a pull request',
    group: 'pr_review',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        approved: { type: 'boolean', description: 'true to approve, false to remove approval' },
      },
      required: ['workspace', 'repository', 'pull_request_id', 'approved'],
    },
  },
  {
    name: 'set_review_status',
    description: 'Request changes on or remove a change request from a pull request',
    group: 'pr_review',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        request_changes: { type: 'boolean', description: 'true to request changes, false to remove change request' },
        comment: { type: 'string', description: 'Explanation for the review status (optional). On Cloud it is posted only when request_changes is true' },
      },
      required: ['workspace', 'repository', 'pull_request_id', 'request_changes'],
    },
  },

  // ── PR_TASKS (server_only) ────────────────────────────────────────────────
  {
    name: 'list_pr_tasks',
    description: 'List all tasks on a pull request (Bitbucket Server only)',
    group: 'pr_tasks',
    availability: 'server_only',
    inputSchema: {
      type: 'object',
      properties: { workspace: W, repository: R, pull_request_id: PRID },
      required: ['workspace', 'repository', 'pull_request_id'],
    },
  },
  {
    name: 'create_pr_task',
    description: 'Create a new task on a pull request (Bitbucket Server only)',
    group: 'pr_tasks',
    availability: 'server_only',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        text: { type: 'string', description: 'Task description' },
      },
      required: ['workspace', 'repository', 'pull_request_id', 'text'],
    },
  },
  {
    name: 'update_pr_task',
    description: 'Update the text of an existing task on a pull request (Bitbucket Server only)',
    group: 'pr_tasks',
    availability: 'server_only',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        task_id: TASK_ID,
        text: { type: 'string', description: 'New task description' },
      },
      required: ['workspace', 'repository', 'pull_request_id', 'task_id', 'text'],
    },
  },
  {
    name: 'delete_pr_task',
    description: 'Delete a task from a pull request (Bitbucket Server only)',
    group: 'pr_tasks',
    availability: 'server_only',
    inputSchema: {
      type: 'object',
      properties: { workspace: W, repository: R, pull_request_id: PRID, task_id: TASK_ID },
      required: ['workspace', 'repository', 'pull_request_id', 'task_id'],
    },
  },
  {
    name: 'set_pr_task_status',
    description: 'Mark a task as done or reopen it on a pull request (Bitbucket Server only)',
    group: 'pr_tasks',
    availability: 'server_only',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        task_id: TASK_ID,
        done: { type: 'boolean', description: 'true to mark done, false to reopen' },
      },
      required: ['workspace', 'repository', 'pull_request_id', 'task_id', 'done'],
    },
  },
  {
    name: 'convert_pr_item',
    description: 'Convert a comment to a task or a task back to a comment (Bitbucket Server only)',
    group: 'pr_tasks',
    availability: 'server_only',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        id: { type: 'number', description: 'Comment ID (when direction is to_task) or Task ID (when direction is to_comment)' },
        direction: {
          type: 'string',
          enum: ['to_task', 'to_comment'],
          description: 'Conversion direction',
        },
      },
      required: ['workspace', 'repository', 'pull_request_id', 'id', 'direction'],
    },
  },

  // ── COMMITS ───────────────────────────────────────────────────────────────
  {
    name: 'list_pr_commits',
    description: 'List all commits in a pull request',
    group: 'commits',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pull_request_id: PRID,
        limit: LIMIT,
        start: START,
        include_build_status: { type: 'boolean', description: 'Include CI/CD build status per commit (Server only, default: false)' },
      },
      required: ['workspace', 'repository', 'pull_request_id'],
    },
  },
  {
    name: 'list_branch_commits',
    description: 'List commits in a branch with optional filters',
    group: 'commits',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        branch_name: { type: 'string', description: 'Branch name' },
        limit: LIMIT,
        start: START,
        since: { type: 'string', description: 'ISO date — only commits after this date (optional)' },
        until: { type: 'string', description: 'ISO date — only commits before this date (optional)' },
        author: { type: 'string', description: 'Filter by author name (optional)' },
        include_merge_commits: { type: 'boolean', description: 'Include merge commits (default: true)' },
        search: { type: 'string', description: 'Search text in commit messages (optional)' },
        include_build_status: { type: 'boolean', description: 'Include CI/CD build status per commit (Server only, default: false)' },
      },
      required: ['workspace', 'repository', 'branch_name'],
    },
  },

  // ── BRANCHES ──────────────────────────────────────────────────────────────
  {
    name: 'list_branches',
    description: 'List branches in a repository',
    group: 'branches',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        filter: { type: 'string', description: 'Filter by name pattern (optional)' },
        limit: LIMIT,
        start: START,
      },
      required: ['workspace', 'repository'],
    },
  },
  {
    name: 'get_branch',
    description: 'Get detailed information about a branch including its latest commit and associated pull requests',
    group: 'branches',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        branch_name: { type: 'string', description: 'Branch name' },
        include_merged_prs: { type: 'boolean', description: 'Include merged PRs from this branch (default: false)' },
      },
      required: ['workspace', 'repository', 'branch_name'],
    },
  },
  {
    name: 'delete_branch',
    description: 'Delete a branch',
    group: 'branches',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        branch_name: { type: 'string', description: 'Branch name to delete' },
        force: { type: 'boolean', description: 'Currently has no effect on either platform: the branch is deleted whether or not it is merged (optional)' },
      },
      required: ['workspace', 'repository', 'branch_name'],
    },
  },

  // ── FILES ─────────────────────────────────────────────────────────────────
  {
    name: 'list_directory_content',
    description: 'List files and directories in a repository path',
    group: 'files',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        path: { type: 'string', description: 'Directory path (default: root, e.g. "src/components")' },
        branch: BRANCH,
      },
      required: ['workspace', 'repository'],
    },
  },
  {
    name: 'get_file_content',
    description: 'Get file content from a repository with smart truncation for large files',
    group: 'files',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        file_path: { type: 'string', description: 'File path, e.g. "src/index.ts"' },
        branch: BRANCH,
        start_line: { type: 'number', description: 'Starting line (1-based, negative = from end) (optional)' },
        line_count: { type: 'number', description: 'Number of lines to return (optional)' },
        full_content: { type: 'boolean', description: 'Return full content regardless of size (default: false)' },
      },
      required: ['workspace', 'repository', 'file_path'],
    },
  },
  {
    name: 'search_files',
    description: 'Search for files by name or path pattern in a repository',
    group: 'files',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pattern: { type: 'string', description: 'Glob pattern, e.g. "*.ts", "**/*.java", "**/Controller*" (optional, returns all files if omitted)' },
        path: { type: 'string', description: 'Subdirectory to search within (optional)' },
        branch: BRANCH,
        limit: { type: 'number', description: 'Max matching files to return (default: 100)' },
      },
      required: ['workspace', 'repository'],
    },
  },

  // ── SEARCH (server_only) ──────────────────────────────────────────────────
  {
    name: 'search_code',
    description: 'Search for code across Bitbucket Server repositories (Server only)',
    group: 'search',
    availability: 'server_only',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: { type: 'string', description: 'Repo slug to search in (optional, searches all repos if omitted)' },
        search_query: { type: 'string', description: 'Term or phrase to search for in code' },
        search_context: {
          type: 'string',
          enum: ['assignment', 'declaration', 'usage', 'exact', 'any'],
          description: 'Search context: assignment (x=y), declaration (defining x), usage (calling x), exact (quoted), any (all patterns, default)',
        },
        file_pattern: { type: 'string', description: 'File path filter, e.g. "*.java", "src/**/*.ts" (optional)' },
        include_patterns: {
          type: 'array',
          items: { type: 'string' },
          description: 'Custom search patterns to include (optional)',
        },
        limit: { type: 'number', description: 'Max results (default: 25)' },
        start: START,
      },
      required: ['workspace', 'search_query'],
    },
  },
  {
    name: 'search_repositories',
    description: 'Search for repositories by name or description (Bitbucket Server only)',
    group: 'search',
    availability: 'server_only',
    inputSchema: {
      type: 'object',
      properties: {
        search_query: { type: 'string', description: 'Repository name or keyword to search for' },
        workspace: { type: 'string', description: 'Project key to filter search (optional)' },
        limit: { type: 'number', description: 'Max results (default: 10)' },
      },
      required: ['search_query'],
    },
  },

  // ── DISCOVERY ─────────────────────────────────────────────────────────────
  {
    name: 'list_projects',
    description: 'List accessible Bitbucket projects (Server) or workspaces (Cloud). Filters apply on Server only',
    group: 'discovery',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Filter by project name (partial match, optional). Server only; ignored on Cloud' },
        permission: { type: 'string', description: 'Filter by permission level, e.g. PROJECT_READ (optional). Server only; ignored on Cloud' },
        limit: LIMIT,
        start: START,
      },
      required: [],
    },
  },
  {
    name: 'list_repositories',
    description: 'List repositories in a workspace (Cloud: workspace required) or, on Server, in a project or across all accessible projects',
    group: 'discovery',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string', description: 'Cloud: workspace slug, REQUIRED (the call fails without it). Server: project key, optional (lists all if omitted)' },
        name: { type: 'string', description: 'Filter by repository name (partial match, optional). Server only; ignored on Cloud' },
        permission: { type: 'string', description: 'Filter by permission level, e.g. REPO_READ (optional). Server only; ignored on Cloud' },
        limit: LIMIT,
        start: START,
      },
      required: [],
    },
  },
  {
    name: 'get_repository',
    description: 'Get details for a single repository (slug, description, mainbranch, clone links, etc.)',
    group: 'discovery',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: { workspace: W, repository: R },
      required: ['workspace', 'repository'],
    },
  },

  // ── COMMITS (standalone) ──────────────────────────────────────────────────
  {
    name: 'compare_commits',
    description: 'Compare two refs (branches, tags, commits). Returns commit list between them plus the unified diff. Use for mainline…release style reviews.',
    group: 'commits',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        from: { type: 'string', description: 'Base ref (branch, tag, or commit) — commits reachable from `to` but not `from` are returned' },
        to: { type: 'string', description: 'Head ref (branch, tag, or commit)' },
        context_lines: { type: 'number', description: 'Context lines around each hunk (default: 3)' },
        include_patterns: {
          type: 'array',
          items: { type: 'string' },
          description: 'Glob patterns to include, e.g. ["*.ts", "src/**/*.js"] (optional)',
        },
        exclude_patterns: {
          type: 'array',
          items: { type: 'string' },
          description: 'Glob patterns to exclude, e.g. ["*.lock", "*.svg"] (optional)',
        },
        file_path: { type: 'string', description: 'Restrict to a specific file path (optional)' },
      },
      required: ['workspace', 'repository', 'from', 'to'],
    },
  },
  {
    name: 'list_commits',
    description: 'List commits in a repository with optional branch/include/exclude filters (repository-wide; for a single branch consider list_branch_commits)',
    group: 'commits',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        branch: { type: 'string', description: 'Branch name (shortcut; equivalent to include=[branch]). Ignored when include is also passed' },
        include: {
          type: 'array',
          items: { type: 'string' },
          description: 'Refs to include (Cloud only); commits reachable from any of them',
        },
        exclude: {
          type: 'array',
          items: { type: 'string' },
          description: 'Refs to exclude (Cloud only); subtracts commits reachable from them',
        },
        limit: LIMIT,
        start: START,
      },
      required: ['workspace', 'repository'],
    },
  },
  {
    name: 'get_commit',
    description: 'Get details for a single commit by hash',
    group: 'commits',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        commit: { type: 'string', description: 'Commit hash (full or abbreviated)' },
      },
      required: ['workspace', 'repository', 'commit'],
    },
  },

  // ── PIPELINES (Cloud only) ────────────────────────────────────────────────
  {
    name: 'trigger_pipeline',
    description: 'Trigger a Bitbucket Cloud pipeline on a branch, commit, or tag. Optionally select a custom pipeline definition and set variables.',
    group: 'pipelines',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        branch: { type: 'string', description: 'Branch name (provide branch, commit, or tag)' },
        commit: { type: 'string', description: 'Commit hash (can be combined with branch)' },
        tag: { type: 'string', description: 'Tag name. When given, branch and commit are ignored' },
        pipeline_name: { type: 'string', description: 'Custom pipeline selector pattern defined in bitbucket-pipelines.yml (optional)' },
        variables: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string' },
              value: { type: 'string' },
              secured: { type: 'boolean' },
            },
            required: ['key', 'value'],
          },
          description: 'Pipeline variables (optional)',
        },
      },
      required: ['workspace', 'repository'],
    },
  },
  {
    name: 'list_pipelines',
    description: 'List Bitbucket Cloud pipelines with optional filters',
    group: 'pipelines',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        status: { type: 'string', description: 'Filter by state name, e.g. IN_PROGRESS, COMPLETED, FAILED (optional)' },
        target_branch: { type: 'string', description: 'Filter by target branch name (optional)' },
        trigger_type: { type: 'string', description: 'Filter by trigger type, e.g. PUSH, MANUAL (optional)' },
        sort: { type: 'string', description: 'Sort expression, default "-created_on" (newest first)' },
        limit: LIMIT,
        start: START,
      },
      required: ['workspace', 'repository'],
    },
  },
  {
    name: 'get_pipeline',
    description: 'Get a Bitbucket Cloud pipeline by UUID (with optional step list)',
    group: 'pipelines',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pipeline_uuid: { type: 'string', description: 'Pipeline UUID (with or without braces)' },
        include_steps: { type: 'boolean', description: 'Include step list (default: true)' },
      },
      required: ['workspace', 'repository', 'pipeline_uuid'],
    },
  },
  {
    name: 'get_pipeline_logs',
    description: 'Get the raw log output for a pipeline step. Returns the last max_bytes characters if the log is large.',
    group: 'pipelines',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        pipeline_uuid: { type: 'string', description: 'Pipeline UUID' },
        step_uuid: { type: 'string', description: 'Step UUID' },
        max_bytes: { type: 'number', description: 'Tail size cap for the returned log (default: 200000)' },
      },
      required: ['workspace', 'repository', 'pipeline_uuid', 'step_uuid'],
    },
  },

  // ── TAGS ──────────────────────────────────────────────────────────────────
  {
    name: 'create_tag',
    description: 'Create a Git tag pointing at a specific commit',
    group: 'tags',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        tag_name: { type: 'string', description: 'Tag name (e.g. release/2026-04-24)' },
        commit: { type: 'string', description: 'Commit hash the tag should point to' },
        message: { type: 'string', description: 'Annotation message (optional; creates annotated tag when provided)' },
      },
      required: ['workspace', 'repository', 'tag_name', 'commit'],
    },
  },

  // ── BRANCH RESTRICTIONS (Cloud only) ──────────────────────────────────────
  {
    name: 'create_branch_restriction',
    description: 'Create a branch restriction rule (push/merge/delete/force prevention, merge checks). Bitbucket Cloud only.',
    group: 'restrictions',
    availability: 'both',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: W,
        repository: R,
        kind: {
          type: 'string',
          description: 'Restriction kind (e.g. push, force, delete, require_approvals_to_merge, require_passing_builds_to_merge, require_default_reviewer_approvals_to_merge, require_tasks_to_be_completed, restrict_merges)',
        },
        pattern: { type: 'string', description: 'Branch glob pattern, e.g. "main", "release/*"' },
        users: {
          type: 'array',
          items: { type: 'string' },
          description: 'User UUIDs allowed to bypass (optional)',
        },
        groups: {
          type: 'array',
          items: { type: 'string' },
          description: 'Group slugs allowed to bypass (optional)',
        },
        value: { type: 'number', description: 'Numeric value for rules that take one (e.g. required approval count)' },
      },
      required: ['workspace', 'repository', 'kind', 'pattern'],
    },
  },
];
