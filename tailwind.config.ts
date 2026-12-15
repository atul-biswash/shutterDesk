import type { Config } from "tailwindcss";

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        serif: [
          ["var(--font-serif)", "Georgia", "serif"],
          { fontFeatureSettings: '"lnum"' },
        ],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      colors: {
        background: token("background"),
        surface: {
          DEFAULT: token("surface"),
          raised: token("surface-raised"),
          hover: token("surface-hover"),
        },
        border: {
          DEFAULT: token("border"),
          subtle: token("border-subtle"),
        },
        brand: {
          DEFAULT: token("brand"),
          dim: token("brand-dim"),
          deep: token("brand-deep"),
          subtle: token("brand-subtle"),
        },
        warning: {
          DEFAULT: token("warning"),
          subtle: token("warning-subtle"),
        },
        paper: {
          DEFAULT: token("paper"),
          ink: token("paper-ink"),
          muted: token("paper-muted"),
          subtle: token("paper-subtle"),
          line: token("paper-line"),
          fine: token("paper-fine"),
        },
        text: {
          primary: token("text-primary"),
          secondary: token("text-secondary"),
          muted: token("text-muted"),
          inverse: token("text-inverse"),
        },
        green: {
          profit: token("profit"),
          "profit-muted": token("profit-muted"),
          "profit-subtle": token("profit-subtle"),
        },
        red: {
          expense: token("expense"),
          "expense-muted": token("expense-muted"),
          "expense-subtle": token("expense-subtle"),
        },
        scrim: "var(--scrim)",
      },
      borderRadius: {
        DEFAULT: "8px",
        sm: "4px",
        md: "8px",
        lg: "12px",
        xl: "16px",
      },
      boxShadow: {
        card: "var(--shadow-card)",
        "card-hover": "var(--shadow-card-hover)",
        brand: "var(--shadow-brand)",
        "brand-sm": "var(--shadow-brand-sm)",
        paper: "var(--shadow-paper)",
      },
      keyframes: {
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in": {
          "0%": { opacity: "0", transform: "translateX(-12px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "fade-in": "fade-in 0.4s ease-out forwards",
        "fade-in-delay-1": "fade-in 0.4s 0.1s ease-out forwards",
        "fade-in-delay-2": "fade-in 0.4s 0.2s ease-out forwards",
        "fade-in-delay-3": "fade-in 0.4s 0.3s ease-out forwards",
        "fade-in-delay-4": "fade-in 0.4s 0.4s ease-out forwards",
        "slide-in": "slide-in 0.3s ease-out forwards",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
