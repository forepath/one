import {
  TOOL_EMBED_LIST_LIMIT,
  asNumber,
  asString,
  toResultText,
  type ToolCall,
  type ToolEmbedView,
  truncateText,
} from '@forepath/agenstra/frontend/util-contributor-host';

import { parseGrepHits, parsePathList, parseUnifiedDiffLines, parseWebSearchHits } from './tool-results.utils';

function buildShellEmbed({ name, args, result, isError, title }: ToolCall): ToolEmbedView | undefined {
  const command = asString(args['command']) ?? asString(args['cmd']) ?? (title && title !== name ? title : undefined);
  const outputRaw = toResultText(result);
  const { text: output, truncated } = truncateText(outputRaw);

  // Still render when we only have stdout/stderr (common when only tool_result was persisted).
  if (!command && !output) {
    return undefined;
  }

  return {
    kind: 'bash',
    command: command ?? name,
    workdir: asString(args['workdir']) ?? asString(args['cwd']),
    output: output.length > 0 ? output : undefined,
    truncated,
    isError,
  };
}

function buildReadEmbed({ args, result, title }: ToolCall): ToolEmbedView | undefined {
  const filePath =
    asString(args['filePath']) ??
    asString(args['file_path']) ??
    asString(args['path']) ??
    asString(args['file']) ??
    (title && title.includes('/') ? title : undefined);
  const contentRaw = toResultText(result);
  const { text: content, truncated } = truncateText(contentRaw);

  if (!filePath && !content) {
    return undefined;
  }

  return {
    kind: 'read',
    filePath: filePath ?? 'file',
    offset: asNumber(args['offset']),
    limit: asNumber(args['limit']),
    content: content.length > 0 ? content : undefined,
    truncated,
  };
}

function buildGlobEmbed({ args, result }: ToolCall): ToolEmbedView | undefined {
  const pattern = asString(args['pattern']) ?? asString(args['glob']) ?? '*';
  const all = parsePathList(result);
  const truncated = all.length > TOOL_EMBED_LIST_LIMIT;

  if (!asString(args['pattern']) && !asString(args['glob']) && all.length === 0) {
    return undefined;
  }

  return {
    kind: 'glob',
    pattern,
    path: asString(args['path']),
    files: all.slice(0, TOOL_EMBED_LIST_LIMIT),
    truncated,
    total: all.length,
  };
}

function buildGrepEmbed({ args, result, title }: ToolCall): ToolEmbedView | undefined {
  const pattern = asString(args['pattern']) ?? asString(args['query']) ?? asString(args['q']) ?? '';
  const all = parseGrepHits(result);
  const truncated = all.length > TOOL_EMBED_LIST_LIMIT;

  if (!pattern && all.length === 0) {
    return undefined;
  }

  return {
    kind: 'grep',
    pattern: pattern || (title ?? 'grep'),
    path: asString(args['path']),
    include: asString(args['include']),
    hits: all.slice(0, TOOL_EMBED_LIST_LIMIT),
    truncated,
    total: all.length,
  };
}

function buildEditEmbed({ args, result }: ToolCall): ToolEmbedView | undefined {
  const filePath =
    asString(args['filePath']) ?? asString(args['path']) ?? asString(args['file_path']) ?? asString(args['file']);

  if (!filePath) {
    return undefined;
  }

  const oldString = asString(args['oldString']) ?? asString(args['old_string']) ?? asString(args['oldText']);
  const newString = asString(args['newString']) ?? asString(args['new_string']) ?? asString(args['newText']);
  const contentRaw = oldString || newString ? '' : toResultText(result);
  const { text: content, truncated: contentTruncated } = truncateText(contentRaw);
  const oldT = oldString ? truncateText(oldString) : undefined;
  const newT = newString ? truncateText(newString) : undefined;

  return {
    kind: 'edit',
    filePath,
    oldString: oldT?.text,
    newString: newT?.text,
    content: content.length > 0 ? content : undefined,
    truncated: Boolean(oldT?.truncated || newT?.truncated || contentTruncated),
  };
}

function buildWriteEmbed({ args, result }: ToolCall): ToolEmbedView | undefined {
  const filePath =
    asString(args['filePath']) ?? asString(args['path']) ?? asString(args['file_path']) ?? asString(args['file']);

  if (!filePath) {
    return undefined;
  }

  const contentRaw = asString(args['content']) ?? asString(args['contents']) ?? toResultText(result);
  const { text: content, truncated } = truncateText(contentRaw);

  return {
    kind: 'write',
    filePath,
    content: content.length > 0 ? content : undefined,
    truncated,
  };
}

function buildPatchEmbed({ args, result }: ToolCall): ToolEmbedView | undefined {
  const patchText = asString(args['patchText']) ?? asString(args['patch']) ?? toResultText(result);

  if (!patchText.trim()) {
    return undefined;
  }

  const { text, truncated } = truncateText(patchText);

  return {
    kind: 'patch',
    lines: parseUnifiedDiffLines(text),
    truncated,
  };
}

function buildWebFetchEmbed({ args, result, isError }: ToolCall): ToolEmbedView | undefined {
  const url = asString(args['url']);

  if (!url) {
    return undefined;
  }

  const bodyRaw = toResultText(result);
  const { text: body, truncated } = truncateText(bodyRaw);

  return {
    kind: 'webfetch',
    url,
    format: asString(args['format']),
    body: body.length > 0 ? body : undefined,
    truncated,
    isError,
  };
}

function buildWebSearchEmbed({ args, result, isError }: ToolCall): ToolEmbedView | undefined {
  const query =
    asString(args['query']) ?? asString(args['q']) ?? asString(args['search']) ?? asString(args['prompt']) ?? '';

  if (!query && result === undefined) {
    return undefined;
  }

  const all = parseWebSearchHits(result);
  const truncated = all.length > TOOL_EMBED_LIST_LIMIT;

  return {
    kind: 'websearch',
    query: query || 'Search',
    hits: all.slice(0, TOOL_EMBED_LIST_LIMIT),
    truncated,
    total: all.length,
    isError,
  };
}

function buildSubagentEmbed({ args, result }: ToolCall): ToolEmbedView | undefined {
  const description = asString(args['description']) ?? '';
  const prompt = asString(args['prompt']) ?? '';
  const subagentType =
    asString(args['subagent_type']) ?? asString(args['subagentType']) ?? asString(args['agent']) ?? 'task';

  if (!description && !prompt) {
    return undefined;
  }

  const resultRaw = toResultText(result);
  const { text: resultPreview, truncated } = truncateText(resultRaw, 2_000);

  return {
    kind: 'task',
    description: description || subagentType,
    prompt,
    subagentType,
    resultPreview: resultPreview.length > 0 ? resultPreview : undefined,
    truncated,
  };
}

function buildSkillEmbed({ args, result }: ToolCall): ToolEmbedView | undefined {
  const skillName = asString(args['name']) ?? asString(args['skill']);

  if (!skillName) {
    return undefined;
  }

  const resultRaw = toResultText(result);
  const { text: resultPreview, truncated } = truncateText(resultRaw, 2_000);

  return {
    kind: 'skill',
    name: skillName,
    resultPreview: resultPreview.length > 0 ? resultPreview : undefined,
    truncated,
  };
}

function buildInvalidToolEmbed({ args, result }: ToolCall): ToolEmbedView | undefined {
  const tool = asString(args['tool']) ?? 'unknown';
  const error = asString(args['error']) ?? (toResultText(result) || 'Invalid tool call');

  return {
    kind: 'invalid',
    tool,
    error,
  };
}

const BUILDERS = new Map<string, (call: ToolCall) => ToolEmbedView | undefined>([
  ['bash', buildShellEmbed],
  ['shell', buildShellEmbed],
  ['execute', buildShellEmbed],
  ['read', buildReadEmbed],
  ['glob', buildGlobEmbed],
  ['grep', buildGrepEmbed],
  ['search', buildGrepEmbed],
  ['edit', buildEditEmbed],
  ['str_replace', buildEditEmbed],
  ['strreplace', buildEditEmbed],
  ['write', buildWriteEmbed],
  ['apply_patch', buildPatchEmbed],
  ['applypatch', buildPatchEmbed],
  ['patch', buildPatchEmbed],
  ['webfetch', buildWebFetchEmbed],
  ['web_fetch', buildWebFetchEmbed],
  ['websearch', buildWebSearchEmbed],
  ['web_search', buildWebSearchEmbed],
  ['task', buildSubagentEmbed],
  ['subagent', buildSubagentEmbed],
  ['skill', buildSkillEmbed],
  ['invalid', buildInvalidToolEmbed],
]);

/** How the chat shows a call of a tool of OpenCode. Without a result the chat shows the call as text. */
export function buildToolEmbed(call: ToolCall): ToolEmbedView | undefined {
  return BUILDERS.get(call.name)?.(call);
}
