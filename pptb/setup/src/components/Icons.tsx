import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 16, ...props }: IconProps) {
    return {
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.8,
        strokeLinecap: "round" as const,
        strokeLinejoin: "round" as const,
        "aria-hidden": true,
        ...props,
    };
}

export function Alm4DataverseMark({ size = 24, ...props }: IconProps) {
    return (
        <svg
            {...props}
            width={size}
            height={size}
            viewBox="0 0 512 512"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
        >
            <path
                d="M256 256C224 196 184 168 140 168 88 168 48 207 48 256s40 88 92 88c44 0 84-28 116-88 32-60 72-88 116-88 52 0 92 39 92 88s-40 88-92 88c-44 0-84-28-116-88Z"
                strokeWidth={52}
            />
            <g transform="translate(331 215) scale(3.4)">
                <path d="M4 12a8 8 0 0 1 8-8c2.5 0 4.8 1.1 6.3 2.9L21 9" strokeWidth={6} />
                <path d="M21 3v6h-6" strokeWidth={6} />
            </g>
        </svg>
    );
}

export function GitHubIcon({ size = 16, ...props }: IconProps) {
    return (
        <svg {...props} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
        </svg>
    );
}

export function AzureDevOpsIcon({ size = 16, ...props }: IconProps) {
    return (
        <svg {...props} width={size} height={size} viewBox="0 0 34 35" fill="currentColor" aria-hidden>
            <path d="M34 6.375V27.0725L25.5 34.0425L12.325 29.24V34L4.86625 24.2462L26.605 25.9463V7.31L34 6.375ZM26.7538 7.41625L14.5562 0V4.86625L3.3575 8.16L0 12.4737V22.27L4.8025 24.395V11.8363L26.7538 7.41625Z" />
        </svg>
    );
}

export function DownloadIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="M12 3v12" />
            <path d="m7 11 5 5 5-5" />
            <path d="M4 21h16" />
        </svg>
    );
}

export function GearIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.86a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 8.96 4.5 1.7 1.7 0 0 0 10 2.94V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15Z" />
        </svg>
    );
}

export function FolderIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
        </svg>
    );
}

export function CopyIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
        </svg>
    );
}

export function ExternalIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="M14 4h6v6" />
            <path d="M20 4 10 14" />
            <path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5" />
        </svg>
    );
}

export function RefreshIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="M20 11a8 8 0 0 0-14-4L4 9" />
            <path d="M4 4v5h5" />
            <path d="M4 13a8 8 0 0 0 14 4l2-2" />
            <path d="M20 20v-5h-5" />
        </svg>
    );
}

export function CheckIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="m5 12 4 4L19 6" />
        </svg>
    );
}

export function AlertIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="M12 3 2.5 20h19L12 3Z" />
            <path d="M12 9v5" />
            <path d="M12 17h.01" />
        </svg>
    );
}

export function InfoIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5" />
            <path d="M12 8h.01" />
        </svg>
    );
}

export function CloseIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="m6 6 12 12M18 6 6 18" />
        </svg>
    );
}

export function SunIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
    );
}

export function MoonIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        </svg>
    );
}

export function PlayIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="M7 4.5v15l13-7.5-13-7.5Z" />
        </svg>
    );
}

export function ShieldIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="M12 3 4.5 6v6c0 5 3.2 8 7.5 9 4.3-1 7.5-4 7.5-9V6L12 3Z" />
            <path d="m9 12 2 2 4-4" />
        </svg>
    );
}

export function TerminalIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="m7 9 3 3-3 3M13 15h4" />
        </svg>
    );
}

export function ChevronIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="m9 6 6 6-6 6" />
        </svg>
    );
}

export function StarIcon({ filled = false, ...props }: IconProps & { filled?: boolean }) {
    return (
        <svg {...base(props)} fill={filled ? "currentColor" : "none"}>
            <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z" />
        </svg>
    );
}

export function GlobeIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
    );
}

export function SearchIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
        </svg>
    );
}

export function TrashIcon(props: IconProps) {
    return (
        <svg {...base(props)}>
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
        </svg>
    );
}
