import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { Label } from "./label";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

const meta = {
  title: "Overlays/Popover",
  component: Popover,
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">State</Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="Filter by state">
        <div className="flex items-center gap-2">
          <Checkbox id="reading" />
          <Label htmlFor="reading">Reading</Label>
        </div>
      </PopoverContent>
    </Popover>
  ),
};
