/** @type {import('tailwindcss').Config} */
export default {
    content: ["./index.html", "./src/**/*.{js,jsx}"],
    theme: {
      extend: {
        colors: {
          // Dark theme palette — matches ChatGPT/Claude feel
          surface: {
            DEFAULT: "#212121",   // main background
            sidebar: "#171717",   // sidebar background
            input:   "#2f2f2f",   // input area background
            message: "#2a2a2a",   // assistant message bubble
            hover:   "#2f2f2f",   // hover states
            border:  "#3a3a3a",   // borders/dividers
          },
          brand: {
            DEFAULT: "#10a37f",   // green accent (like ChatGPT)
            hover:   "#0d8a6c",
            muted:   "#1a3a30",
          },
          text: {
            primary:   "#ececec",
            secondary: "#9a9a9a",
            muted:     "#6a6a6a",
          },
        },
        fontFamily: {
          sans: ["Inter", "system-ui", "sans-serif"],
          mono: ["JetBrains Mono", "Fira Code", "monospace"],
        },
        typography: (theme) => ({
          invert: {
            css: {
              "--tw-prose-body": theme("colors.text.primary"),
              "--tw-prose-headings": theme("colors.text.primary"),
              "--tw-prose-code": "#e2e8f0",
              "--tw-prose-pre-bg": "#1a1a1a",
              "--tw-prose-bullets": theme("colors.text.secondary"),
              "--tw-prose-links": theme("colors.brand.DEFAULT"),
            },
          },
        }),
      },
    },
    plugins: [require("@tailwindcss/typography")],
  };