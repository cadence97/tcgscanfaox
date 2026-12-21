export class File { exists = false; uri = ''; modificationTime = 0; constructor(..._a: any[]) {} async text() { return ''; } static async downloadFileAsync() { throw new Error('stub'); } }
export class Directory { exists = true; constructor(..._a: any[]) {} create() {} }
export const Paths = { document: '/tmp' };
