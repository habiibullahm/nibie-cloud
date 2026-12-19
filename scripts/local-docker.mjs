import { execFileSync } from 'node:child_process';

export function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

const endpoint = docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}');
if (process.env.DOCKER_HOST || !/^(npipe:\/\/\/\/\.\/pipe\/(docker_engine|dockerDesktopLinuxEngine)|unix:\/\/\/var\/run\/docker\.sock)$/.test(endpoint)) {
  throw new Error('Use a local Docker context with DOCKER_HOST unset.');
}

export const project = 'nibie-cloud-local';
