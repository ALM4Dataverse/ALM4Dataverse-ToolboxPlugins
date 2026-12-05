const WINDOWS_DRIVE = /^[a-zA-Z]:[\\/]/;
const WINDOWS_UNC = /^\\\\/;

export function isWindowsPath(value: string): boolean {
    return WINDOWS_DRIVE.test(value) || WINDOWS_UNC.test(value);
}

export function joinPath(base: string, ...parts: string[]): string {
    const separator = isWindowsPath(base) ? "\\" : "/";
    let result = base.replace(/[\\/]+$/, "");
    for (const part of parts) {
        const clean = part.replace(/^[\\/]+/, "").replace(/[\\/]+$/, "");
        if (!clean) {
            continue;
        }
        result += `${separator}${clean}`;
    }
    return result;
}

export function fileNameOf(value: string): string {
    const segments = value.split(/[\\/]/);
    return segments[segments.length - 1] ?? value;
}
