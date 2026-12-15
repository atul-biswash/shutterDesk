import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#16121D",
        }}
      >
        <svg width="124" height="124" viewBox="0 0 48 48">
          <path
            d="M35.89 13.29A16 16 0 1 0 35.89 34.71"
            fill="none"
            stroke="#B69CFF"
            strokeWidth="7"
          />
          <circle cx="24" cy="24" r="5.5" fill="#F4EEE4" />
          <circle cx="40" cy="24" r="2.75" fill="#B69CFF" />
        </svg>
      </div>
    ),
    size
  );
}
