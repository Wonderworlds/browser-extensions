import type { Meta, StoryObj } from "@storybook/react-vite";
import { Progress } from "./progress";

const meta = {
  title: "Display/Progress",
  component: Progress,
  args: { value: 40, "aria-label": "Chapters read" },
  argTypes: {
    value: { control: { type: "range", min: 0, max: 100 } },
    tone: { control: "select", options: ["default", "success"] },
  },
} satisfies Meta<typeof Progress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Complete: Story = { args: { value: 100, tone: "success" } };
export const Empty: Story = { args: { value: 0 } };
