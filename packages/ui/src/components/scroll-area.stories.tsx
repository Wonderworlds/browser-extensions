import type { Meta, StoryObj } from "@storybook/react-vite";
import { ScrollArea } from "./scroll-area";

const meta = {
  title: "Layout/ScrollArea",
  component: ScrollArea,
} satisfies Meta<typeof ScrollArea>;

export default meta;
type Story = StoryObj<typeof meta>;

const tags = Array.from({ length: 40 }, (_, i) => `v1.${40 - i}`);

export const Default: Story = {
  render: () => (
    <ScrollArea className="h-56 w-48 rounded-md border">
      <ul className="p-4 text-sm">
        {tags.map((tag) => (
          <li key={tag} className="py-1">
            {tag}
          </li>
        ))}
      </ul>
    </ScrollArea>
  ),
};
