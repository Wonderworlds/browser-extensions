import type { Meta, StoryObj } from "@storybook/react-vite";
import { MailIcon } from "lucide-react";
import { Button } from "./button";

const meta = {
  title: "Inputs/Button",
  component: Button,
  args: { children: "Button" },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "secondary", "outline", "ghost", "link", "destructive"],
    },
    size: { control: "select", options: ["xs", "sm", "default", "lg"] },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Secondary: Story = { args: { variant: "secondary" } };
export const Outline: Story = { args: { variant: "outline" } };
export const Destructive: Story = { args: { variant: "destructive", children: "Delete" } };
export const WithIcon: Story = {
  args: {
    children: (
      <>
        <MailIcon /> Login with email
      </>
    ),
  },
};
export const Icon: Story = {
  args: { size: "icon", "aria-label": "Send email", children: <MailIcon /> },
};
export const Disabled: Story = { args: { disabled: true } };
