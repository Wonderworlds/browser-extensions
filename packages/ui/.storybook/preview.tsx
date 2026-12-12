import "../src/styles/theme.css";
import { withThemeByClassName } from "@storybook/addon-themes";
import type { Preview } from "@storybook/react-vite";
import { TooltipProvider } from "../src/components/tooltip";

const preview: Preview = {
  parameters: {
    layout: "centered",
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
    a11y: { test: "error" },
    backgrounds: { disable: true },
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="bg-background p-6 text-foreground">
          <Story />
        </div>
      </TooltipProvider>
    ),
    withThemeByClassName({
      themes: { light: "", dark: "dark" },
      defaultTheme: "light",
      parentSelector: "html",
    }),
  ],
  tags: ["autodocs"],
};

export default preview;
