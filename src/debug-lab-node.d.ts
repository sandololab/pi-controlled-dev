declare module 'node:fs' {
  export function cpSync(source: string, destination: string, options: {
    recursive: true; verbatimSymlinks: true; errorOnExist: true; force: false; filter: (source: string) => boolean;
  }): void;
}
