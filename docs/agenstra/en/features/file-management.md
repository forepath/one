<!-- nav: File Management -->

# File Management

File system operations in agent containers. Read, write, create, delete, and move files and directories.

## Overview

File management enables you to interact with the file system in agent containers. All operations are performed directly in the container's workspace, which typically contains a cloned Git repository.

Workspace **code search** (path + text content) is indexed on the agent-controller OpenSearch instance from manager change notifications. See [Workspace code search](./workspace-code-search.md). Remote `fileUpdateNotification` events (including `socketId: system`) keep open editor previews in sync without putting file bodies on the websocket.

For dirty text editors, notifications are checked against the current editor content, the saved version, and any in-flight save before displaying an external-change conflict. This handles system notifications arriving before the save HTTP response, as well as duplicate notifications, without a time-based suppression window that could hide genuine remote edits. Save completion follows explicit success/failure actions; failed saves and edits made while saving remain dirty. Verification failures are logged and retain the conflict prompt so local edits are not silently overwritten. Websocket payloads remain unchanged.

## File Operations

### List Directory

Browse the file system structure:

- Navigate through directories
- View files and subdirectories
- See file metadata (size, type)

Relative paths such as `apps` resolve under the worker workspace root (`/app/apps` for OpenCode). Docker exec output is decoded using its eight-byte frame headers before listing or metadata parsing, and listing commands use argv directly to preserve shell quoting. Entries removed between listing and metadata lookup are skipped without hiding the remaining files. Directory and other metadata command failures propagate as errors rather than being reported as an empty directory.

### Read File

Open and view file contents over raw HTTP bytes (not JSON/base64):

- Response body is the file bytes; classification via `X-File-Type` (`text` | `image` | `video` | `audio` | `pdf` | `binary`) and concrete `Content-Type`
- Always advertises `Accept-Ranges: bytes`; clients may send `Range` for partial reads (**206** + `Content-Range`)
- **HEAD** returns the same classification headers + `Content-Length` with no body so the UI can decide the renderer before transferring bytes
- Optional `?download=true` sets `Content-Disposition: attachment`
- UI: Monaco for text; image / video / audio / PDF preview; binary (and oversized files) show download-only without a full GET
- Large files should use Range fetches when over the single-response budget

### Write File

Edit and save file contents as raw bytes:

- Prefer matching `Content-Type`; optional `X-File-Type`
- Agent-manager and controller parse **all** file PUT bodies as raw bytes (matched by route, not MIME allowlist), so uploads work for any `Content-Type` the browser sends
- Single PUT without `Content-Range`: full file, hard cap **10MB**
- Chunked upload: sequential `Content-Range: bytes start-end/total` (+ optional `X-Upload-Id`); assembled total up to **100MB**
- File-tree uploads use `Blob.slice` chunks and show percent on pending-upload rows

### Create File or Directory

Create new files or directories:

- Create empty files or directories only (`{ type }`); write content with PUT
- Create empty directories
- Set file permissions

### Delete File or Directory

Remove files or directories:

- Delete individual files
- Delete directories (recursive)
- Confirm before deletion

### Move File or Directory

Move or rename files and directories:

- Move files to different locations
- Rename files and directories
- Update file paths
- In the Web IDE file tree: **Cut (Ctrl/Cmd+X) + Paste (Ctrl/Cmd+V)** moves one or many selected files/folders (queued). Open editor tabs are remapped when paths change.

### Copy / paste (Web IDE)

The agent console file tree clipboard:

- **Copy** duplicates files and entire folder subtrees into the paste target
- **Cut** moves selection (including folders) into the paste target
- Name collisions on copy/upload prompt **Replace** vs **Keep both** (`name (1).ext`); cut collisions always keep both
- Header upload targets the single selected folder when applicable; otherwise workspace root
- Collapsed paste targets expand automatically (same as upload)
- Multi-select uses topmost roots only

Implementation notes live in the feature library doc `libs/domains/agenstra/frontend/feature-agent-console/docs/file-tree.md`.

## File Operation Flow

```mermaid
sequenceDiagram
    participant U as User
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant C as Container

    U->>F: Read File
    F->>AC: GET .../files/:path (arraybuffer, optional Range)
    AC->>AM: GET .../files/:path
    AM->>C: Read bytes
    C-->>AM: File bytes
    AM-->>AC: 200/206 + X-File-Type + raw body
    AC-->>F: StreamableFile + headers
    F->>F: Preview / Monaco / download

    U->>F: Save / upload File
    F->>AC: PUT raw body (or Content-Range chunks)
    AC->>AM: PUT .../files/:path
    AM->>C: Write (assemble if chunked)
    C-->>AM: Success
    AM->>AM: Notify Other Clients (fileUpdate)
    AM-->>AC: 204
    AC-->>F: 204
    F->>F: Show Success
```

## Real-time File Updates

When a file is modified, other connected clients are notified via WebSocket:

```typescript
{
  event: 'fileUpdate',
  payload: {
    agentId: 'agent-uuid',
    path: '/path/to/file'
  }
}
```

This enables real-time collaboration and ensures all clients see the latest file state.

## API Endpoints

### File Operations

- `GET /api/clients/:id/agents/:agentId/files` - List directory contents
- `GET /api/clients/:id/agents/:agentId/files/:path` - Read file bytes (`X-File-Type`, optional `Range` / `download`)
- `POST /api/clients/:id/agents/:agentId/files/:path` - Create empty file or directory
- `PUT /api/clients/:id/agents/:agentId/files/:path` - Write file bytes (optional `Content-Range` chunks)
- `DELETE /api/clients/:id/agents/:agentId/files/:path` - Delete file or directory
- `PATCH /api/clients/:id/agents/:agentId/files/:path` - Move file or directory

For detailed API documentation, see the application and API reference docs linked below.

## Workspace confinement

The file API only operates inside the agent workspace (`/app` for OpenCode):

- Relative paths (including `./…`) resolve under the workspace root. Absolute paths are accepted only when they already point inside the workspace (for example `/app/src/main.ts`); any other absolute path (`/etc/passwd`, `/opt/workspace/…`, `/home/agenstra/…`) is rejected with **400**.
- `..` segments, null bytes and other control characters are rejected. Mutations of the workspace root itself (write, create, delete, move) are rejected. The agent-controller additionally rejects `.`/`..` file paths before proxying, so URL normalization cannot route them to other agent-manager endpoints.
- Before every operation the agent-manager resolves the canonical target inside the container (`realpath`). Paths whose parent directories or final target are symlinks pointing outside the workspace are rejected with **400** (`Path resolves outside the agent workspace`). Deleting or moving a symlink affects the link itself, never its target.
- All file commands — including reads, which stream bytes via `cat` instead of `docker cp` — run as the unprivileged agent runtime user (`agenstra`, UID 10001), the same user that owns `/app` and runs OpenCode. A race that swaps a directory for a symlink after the check therefore gains no privileges beyond those the agent already has.

Configuration that Agenstra injects outside the workspace — OpenCode layer files (for example under `~/.config/opencode`) and context attachments under `/opt/agenstra/context` — is written by the agent-controller through the manager's separate, controller-internal `system-files` API. Those paths are root-owned and read-only for the runtime user and are not reachable through the user-facing file API. See [Agent configuration](./agent-configuration.md) and the agent-manager application docs.

## Related documentation

- **[Web IDE](./web-ide.md)** Monaco Editor integration
- **[Version Control](./version-control.md)** Git operations
- **[Agent Management](./agent-management.md)** Agent containers

---

_For detailed file operation information, see the application docs linked below._
