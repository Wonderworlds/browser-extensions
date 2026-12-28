import type { Meta, StoryObj } from "@storybook/react-vite";
import { Label } from "./label";
import { RadioGroup, RadioGroupItem } from "./radio-group";

const meta = {
  title: "Inputs/RadioGroup",
  component: RadioGroup,
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <RadioGroup defaultValue="merge" aria-label="Import mode">
      <div className="flex items-center gap-2">
        <RadioGroupItem id="merge" value="merge" />
        <Label htmlFor="merge">Merge</Label>
      </div>
      <div className="flex items-center gap-2">
        <RadioGroupItem id="replace" value="replace" />
        <Label htmlFor="replace">Replace</Label>
      </div>
      <div className="flex items-center gap-2">
        <RadioGroupItem id="disabled" value="disabled" disabled />
        <Label htmlFor="disabled">Unavailable</Label>
      </div>
    </RadioGroup>
  ),
};
