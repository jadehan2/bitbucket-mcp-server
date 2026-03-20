# Bitbucket MCP Server

Bitbucket API를 MCP(Model Context Protocol) 형태로 노출하는 서버입니다.  
우리 팀에서는 주로 Bitbucket Cloud용으로 사용하며, PR 조회/생성/수정/리뷰 작업을 에이전트에서 직접 수행할 수 있게 해줍니다.

## 개요

이 저장소는 사내용으로 복잡한 배포 없이 바로 사용할 수 있습니다.

기본 사용 흐름:

1. 저장소를 clone 한다
2. `npm install`을 실행한다
3. `npm run build`를 실행한다
4. MCP 클라이언트에 `build/index.js`를 등록한다
5. Bitbucket 인증 정보를 환경변수로 설정한다

## 주요 기능

- PR 조회: `get_pull_request`, `list_pull_requests`
- PR 생성/수정: `create_pull_request`, `update_pull_request`
- PR 리뷰: `get_pull_request_diff`, `set_pr_approval`, `set_review_status`
- PR 코멘트: `add_comment`, `delete_comment`
- 브랜치/커밋 조회: `list_branches`, `get_branch`, `list_pr_commits`, `list_branch_commits`
- 파일 탐색: `list_directory_content`, `get_file_content`, `search_files`
- 저장소 탐색: `list_projects`, `list_repositories`

Bitbucket Server 전용 기능도 일부 포함되어 있지만, 우리 팀의 일반적인 사용 기준은 Bitbucket Cloud입니다.

## 설치

### 사내 사용 방식

가장 단순한 방법은 저장소를 직접 clone 해서 쓰는 것입니다.

```bash
git clone <this-repository-url>
cd bitbucket-mcp-server
npm install
npm run build
```

빌드가 끝나면 MCP 클라이언트가 `build/index.js`를 실행하도록 설정하면 됩니다.

## 인증

Bitbucket Cloud에서는 App Password를 사용합니다.

필수 환경변수:

- `BITBUCKET_USERNAME`
- `BITBUCKET_APP_PASSWORD`

선택 환경변수:

- `BITBUCKET_BASE_URL`: Bitbucket Server를 사용할 때만 필요
- `BITBUCKET_TOOL_GROUPS`: 필요한 tool group만 노출하고 싶을 때 사용

### App Password 생성

1. Bitbucket 로그인
2. `https://bitbucket.org/account/settings/app-passwords/` 이동
3. App Password 생성
4. 아래 권한 선택

- Account: Read
- Repositories: Read, Write
- Pull requests: Read, Write

## MCP 설정 예시

```json
{
  "mcpServers": {
    "bitbucket": {
      "command": "node",
      "args": ["/absolute/path/to/bitbucket-mcp-server/build/index.js"],
      "env": {
        "BITBUCKET_USERNAME": "your-username",
        "BITBUCKET_APP_PASSWORD": "your-app-password"
      }
    }
  }
}
```

다음 값을 실제 환경에 맞게 바꿔서 사용하면 됩니다.

- `/absolute/path/to/bitbucket-mcp-server`: 현재 저장소의 실제 경로
- `your-username`: Bitbucket username
- `your-app-password`: 생성한 App Password

## Tool Group

필요한 도구만 노출하고 싶다면 `BITBUCKET_TOOL_GROUPS`를 설정할 수 있습니다.

사용 가능한 group:

- `pr_core`: PR 조회/생성/수정/머지/반려
- `pr_comments`: PR 코멘트
- `pr_review`: diff 조회, approve, changes request
- `pr_tasks`: PR task 관련 기능, Bitbucket Server 전용
- `commits`: PR/브랜치 커밋 조회
- `branches`: 브랜치 조회/삭제
- `files`: 파일/디렉토리 조회, 파일 검색
- `search`: 코드 검색, Bitbucket Server 전용
- `discovery`: 프로젝트/레포 조회

예시:

```json
{
  "env": {
    "BITBUCKET_TOOL_GROUPS": "pr_core,pr_review,files"
  }
}
```

## 사용 예시

### PR 조회

```json
{
  "tool": "get_pull_request",
  "arguments": {
    "workspace": "soomgo",
    "repository": "account-service",
    "pull_request_id": 123
  }
}
```

### PR 생성

```json
{
  "tool": "create_pull_request",
  "arguments": {
    "workspace": "soomgo",
    "repository": "account-service",
    "title": "Add new feature",
    "source_branch": "feature/new-feature",
    "destination_branch": "main",
    "description": "This PR adds a new feature...",
    "reviewers": [
      "{3994068c-09b9-475f-80fe-17b9b350c489}",
      "5f110d170b38b10022b3ffc3"
    ],
    "close_source_branch": true
  }
}
```

### PR 수정

```json
{
  "tool": "update_pull_request",
  "arguments": {
    "workspace": "soomgo",
    "repository": "account-service",
    "pull_request_id": 123,
    "title": "Updated title",
    "description": "Updated description",
    "destination_branch": "develop",
    "reviewers": [
      "{3994068c-09b9-475f-80fe-17b9b350c489}"
    ]
  }
}
```

### PR 코멘트 추가

```json
{
  "tool": "add_comment",
  "arguments": {
    "workspace": "soomgo",
    "repository": "account-service",
    "pull_request_id": 123,
    "comment_text": "좋은 변경입니다."
  }
}
```

## Reviewer 규칙

- Bitbucket Cloud에서는 reviewer를 username으로 넣지 않습니다.
- Bitbucket Cloud에서는 `uuid` 또는 `account_id`를 사용합니다.
- reviewer 식별자가 필요하면 `get_pull_request` 결과의 `reviewers[].uuid` 또는 `reviewers[].account_id`를 재사용하면 됩니다.
- `update_pull_request`에서 `reviewers`를 생략하면 기존 reviewer와 approval 상태는 유지됩니다.
- `reviewers`를 전달하면 reviewer 목록은 새 값으로 교체됩니다.

## 주의사항

- Bitbucket Cloud와 Bitbucket Server는 reviewer 식별 방식이 다릅니다.
- Bitbucket Cloud에서는 plain username reviewer 입력이 실패할 수 있습니다.
- 팀 내부 사용 기준으로는 clone 후 직접 build 해서 연결하는 방식이 가장 단순합니다.
- 설정이 바뀌었는데 MCP 클라이언트에서 반영되지 않으면 세션 재시작이 필요할 수 있습니다.

## 개발

```bash
npm install
npm run build
```

주요 스크립트:

- `npm run build`: TypeScript 빌드
- `npm start`: 빌드 결과 실행

## 참고

- 저장소 메타데이터의 원본 upstream 정보는 `package.json`에 남아 있을 수 있습니다.
- 현재 이 저장소는 사내 사용에 맞춰 문서와 동작을 일부 조정한 포크 버전입니다.
