# UI Customization & Discover Guide

Breefer Beacon ships a distinct, customizable studio interface that runs the same on Windows, macOS, Linux, and Docker.

## Appearance & Layout Studio

Open the gear button in the top bar to customize the interface. Every setting applies live and is saved in your browser (`localStorage` key `breefer.ui`):

| Setting           | Options                                                                         |
| ----------------- | ------------------------------------------------------------------------------- |
| Theme mode        | Light (warm ink & parchment) or Dark (deep navy)                                |
| Accent color      | Beacon, Teal, Violet, Rose, Ocean, Lime, or a custom color via the color picker |
| Canvas pattern    | Dots, Grid, Blueprint, Plain                                                    |
| Node shape        | Rounded, Soft, Sharp                                                            |
| Interface density | Cozy or Compact                                                                 |
| Text size         | Small, Medium, Large                                                            |
| Motion            | Enable or disable transitions/animations                                        |

**Reset defaults** restores the Beacon palette, dots canvas, soft nodes, cozy density, medium text, and motion enabled.

## Canvas Workflow

- **Drag and drop** nodes from the left palette directly onto the canvas, or click a node to add it near the center.
- **Connect ports** by dragging an output port to a target input port, or click an output port then click a target input port.
- **Search** workflows and nodes from the sidebar search fields; palette categories are collapsible.
- **Fit view** frames all nodes in the visible canvas; **Auto-arrange** lays out nodes left-to-right by graph depth.
- **Zoom** with the − / + controls (percentage readout shown), toggle the **minimap**, and toggle **snap to grid**.
- **Minimap navigation**: click anywhere on the minimap to center the canvas there; the accent rectangle shows the visible viewport.
- Selected edges glow with an accent arrow marker and have a wide click target; press `Delete` to remove the selected edge.
- Press `Escape` to close the Appearance, Version History, and Command Palette dialogs.
- Node cards show category-colored accents, SVG icons, and port labels for multi-port branching nodes.

## Keyboard Shortcuts

| Shortcut                       | Action                           |
| ------------------------------ | -------------------------------- |
| `Ctrl+K` / `Cmd+K`             | Open the command palette         |
| `Ctrl+Z` / `Cmd+Z`             | Undo                             |
| `Ctrl+Shift+Z` / `Cmd+Shift+Z` | Redo                             |
| `Ctrl+C` / `Ctrl+V`            | Copy and paste the selected node |
| `Delete` / `Backspace`         | Remove the selected node or edge |

## Discover Tab

- **Workflow templates**: six runnable starters (AI Daily Digest, Webhook AI Router, GitHub Issue Triage, API Health Monitor, Contact Form Auto-Responder, Data Cleanup Pipeline). Click **Use template** to create a saved workflow and jump to the canvas.
- **Connect AI clients**: copy-ready MCP configs for Claude Desktop, Cursor/Antigravity, and Codex CLI. Replace `/ABS/PATH/TO/breefer_beacon` with your clone path.
- The top bar shows a live **API online/offline** status pill that refreshes every 30 seconds.

## API Reference

| Method | Path                        | Purpose                                                |
| ------ | --------------------------- | ------------------------------------------------------ |
| `GET`  | `/api/templates`            | List Discover workflow templates with steps and counts |
| `POST` | `/api/templates/:id/create` | Create a saved workflow from a template                |
