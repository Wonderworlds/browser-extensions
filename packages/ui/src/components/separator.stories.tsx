import type { Meta, StoryObj } from "@storybook/react-vite";
import { Separator } from "./separator";

const meta = {
  title: "Layout/Separator",
  component: Separator,
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <div className="w-64">
      <p className="text-sm font-medium">Extension settings</p>
      <Separator className="my-3" />
      <div className="flex h-5 items-center gap-3 text-sm">
        <span>General</span>
        <Separator orientation="vertical" />
        <span>Privacy</span>
        <Separator orientation="vertical" />
        <span>About</span>
      </div>
    </div>
  ),
};
