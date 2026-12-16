export default function Ring({ done, total, size }: { done: number; total: number; size: number }) {
    const radius = size / 2 - 5;
    const circumference = 2 * Math.PI * radius;
    const filled = total ? done / total : 0;
    const center = size / 2;

    return (
        <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <circle cx={center} cy={center} r={radius} className="ring-bg" />
            <circle
                cx={center}
                cy={center}
                r={radius}
                className="ring-fg"
                strokeDasharray={`${circumference * filled} ${circumference}`}
                transform={`rotate(-90 ${center} ${center})`}
            />
        </svg>
    );
}
