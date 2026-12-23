import { watermarkRect, type Watermark } from "@/lib/gallery-watermark";

// Define the PNG once per gallery, even when a grid has thousands of photos.
export function LogoDefinition({ mark }: { mark: Watermark }) {
    return (
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
            <defs>
                <image id="gallery-logo-source" width="1" height="1" preserveAspectRatio="none" href={mark.logo} />
            </defs>
        </svg>
    );
}

export function LogoLayer({
    mark,
    width,
    height,
    contain = false,
    preview = false,
}: {
    mark: Watermark;
    width: number;
    height: number;
    contain?: boolean;
    preview?: boolean;
}) {
    const rect = watermarkRect(mark, width, height);
    return (
        <svg
            aria-hidden="true"
            className="gallery-watermark"
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio={contain ? "xMidYMid meet" : "none"}
            style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                pointerEvents: "none",
                opacity: mark.opacity / 100,
            }}
        >
            {preview ? (
                <image href={mark.logo} {...rect} />
            ) : (
                <use
                    href="#gallery-logo-source"
                    transform={`translate(${rect.x} ${rect.y}) scale(${rect.width} ${rect.height})`}
                />
            )}
        </svg>
    );
}
