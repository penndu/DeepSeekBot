const HOME =
  /^(?:\/Users\/[^/]+|\/home\/[^/]+|\/root|\/mnt\/[a-z]\/Users\/[^/]+|[A-Za-z]:[\\/](?:Users|Documents and Settings)[\\/][^\\/]+)(?=[\\/]|$)/iu;

export function homeShortPath(path: string): string {
  const home = HOME.exec(path);
  return home === null ? path : `~${path.slice(home[0].length)}`;
}

const MCP = /^mcp__([^_]+(?:_[^_]+)*?)__(.+)$/u;
const WORDS = /^[A-Za-z0-9_-]+$/u;

function sentence(name: string): string {
  const words = name.split(/[_-]+/u).filter(Boolean);
  const loud = words.every((word) => word === word.toUpperCase());
  const text = words.map((word) => (loud ? word.toLowerCase() : word)).join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function toolDisplayName(toolName: string): string {
  const mcp = MCP.exec(toolName);
  if (mcp !== null) {
    const server = mcp[1]!;
    const tool = mcp[2]!;
    const prefix = `${server.toUpperCase()}_`;
    const own = tool.toUpperCase().startsWith(prefix) ? tool.slice(prefix.length) : tool;
    return WORDS.test(own) && own !== ''
      ? `${sentence(server)} · ${sentence(own)}`
      : `${sentence(server)} · ${tool}`;
  }
  return WORDS.test(toolName) ? sentence(toolName) : toolName;
}
