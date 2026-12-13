import { useId } from "react";
import type { ReactNode } from "react";
import { InfoIcon } from "./Icons";

export interface InfoTipProps {
    label: string;
    children: ReactNode;
}

export function InfoTip({ label, children }: InfoTipProps) {
    const id = useId();
    return (
        <span className="info-tip">
            <button
                type="button"
                className="info-tip-trigger"
                aria-label={label}
                aria-describedby={id}
                title={label}
            >
                <InfoIcon size={14} />
            </button>
            <span className="info-tip-content" role="tooltip" id={id}>
                {children}
            </span>
        </span>
    );
}
