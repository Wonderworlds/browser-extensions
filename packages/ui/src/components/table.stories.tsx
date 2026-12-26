import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./table";

const meta = {
  title: "Display/Table",
  component: Table,
} satisfies Meta<typeof Table>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Table>
      <TableCaption>Reading list</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Title</TableHead>
          <TableHead>State</TableHead>
          <TableHead>Progress</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow data-state="selected">
          <TableCell className="font-medium">Iron Mist</TableCell>
          <TableCell>Reading</TableCell>
          <TableCell>7 of 12</TableCell>
        </TableRow>
        <TableRow>
          <TableCell className="font-medium">Low Tide</TableCell>
          <TableCell>Done</TableCell>
          <TableCell>28 of 28</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  ),
};
