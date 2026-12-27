import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  { ignores: [".next/**", "out/**", "build/**", "next-env.d.ts"] },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // Rendering advice, not a bug: localStorage can only be read after mount.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
];

export default eslintConfig;
