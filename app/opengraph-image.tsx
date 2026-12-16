import { ImageResponse } from "next/og";

export const alt = "Everywidth — See your site at every width";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "72px",
          background: "#17141f",
          color: "#f2f0f8",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div style={{ display: "flex", gap: "18px", alignItems: "flex-end", marginBottom: "40px" }}>
          <div style={{ width: "54px", height: "96px", border: "6px solid #a78bfa", borderRadius: "12px" }} />
          <div style={{ width: "84px", height: "112px", border: "6px solid #8b5cf6", borderRadius: "12px" }} />
          <div style={{ width: "170px", height: "104px", border: "6px solid #ffffff", borderRadius: "12px" }} />
        </div>
        <div
          style={{
            display: "flex",
            gap: "0px",
            fontSize: "44px",
            fontWeight: 800,
            letterSpacing: "-1.76px",
            lineHeight: 1,
            marginBottom: "28px",
          }}
        >
          <span style={{ color: "#ffffff" }}>Every</span>
          <span style={{ color: "#8b5cf6", marginLeft: "-0.88px" }}>width</span>
        </div>
        <div style={{ fontSize: "76px", fontWeight: 800, letterSpacing: "-2px", lineHeight: 1.05 }}>
          See your site at every width.
        </div>
        <div style={{ fontSize: "32px", color: "#a7a3b8", marginTop: "24px" }}>
          Free responsive preview. No account, nothing gated.
        </div>
      </div>
    ),
    { ...size },
  );
}
