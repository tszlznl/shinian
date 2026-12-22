import { Image } from "nsh";
import type { ImageAsset } from "nsh";

import arrowUpDown from "../../assets/icons/arrow-up-down.svg";
import bold from "../../assets/icons/bold.svg";
import bookOpen from "../../assets/icons/book-open.svg";
import check from "../../assets/icons/check.svg";
import chevronDown from "../../assets/icons/chevron-down.svg";
import chevronLeft from "../../assets/icons/chevron-left.svg";
import chevronRight from "../../assets/icons/chevron-right.svg";
import chevronUp from "../../assets/icons/chevron-up.svg";
import chevronsUpDown from "../../assets/icons/chevrons-up-down.svg";
import code from "../../assets/icons/code.svg";
import copy from "../../assets/icons/copy.svg";
import download from "../../assets/icons/download.svg";
import externalLink from "../../assets/icons/external-link.svg";
import fileText from "../../assets/icons/file-text.svg";
import folder from "../../assets/icons/folder.svg";
import folderInput from "../../assets/icons/folder-input.svg";
import folderOpen from "../../assets/icons/folder-open.svg";
import folderPlus from "../../assets/icons/folder-plus.svg";
import highlighter from "../../assets/icons/highlighter.svg";
import image from "../../assets/icons/image.svg";
import italic from "../../assets/icons/italic.svg";
import layoutGrid from "../../assets/icons/layout-grid.svg";
import lightbulb from "../../assets/icons/lightbulb.svg";
import link from "../../assets/icons/link.svg";
import list from "../../assets/icons/list.svg";
import listOrdered from "../../assets/icons/list-ordered.svg";
import listTodo from "../../assets/icons/list-todo.svg";
import maximize2 from "../../assets/icons/maximize-2.svg";
import menu from "../../assets/icons/menu.svg";
import minimize2 from "../../assets/icons/minimize-2.svg";
import minus from "../../assets/icons/minus.svg";
import moon from "../../assets/icons/moon.svg";
import palette from "../../assets/icons/palette.svg";
import panelBottomOpen from "../../assets/icons/panel-bottom-open.svg";
import pin from "../../assets/icons/pin.svg";
import plus from "../../assets/icons/plus.svg";
import quote from "../../assets/icons/quote.svg";
import redo from "../../assets/icons/redo.svg";
import search from "../../assets/icons/search.svg";
import settings from "../../assets/icons/settings.svg";
import star from "../../assets/icons/star.svg";
import strikethrough from "../../assets/icons/strikethrough.svg";
import sun from "../../assets/icons/sun.svg";
import table from "../../assets/icons/table.svg";
import trash2 from "../../assets/icons/trash-2.svg";
import underline from "../../assets/icons/underline.svg";
import undo from "../../assets/icons/undo.svg";
import upload from "../../assets/icons/upload.svg";
import x from "../../assets/icons/x.svg";

export const LUCIDE_ICONS = {
  "arrow-up-down": arrowUpDown,
  bold,
  "book-open": bookOpen,
  check,
  "chevron-down": chevronDown,
  "chevron-left": chevronLeft,
  "chevron-right": chevronRight,
  "chevron-up": chevronUp,
  "chevrons-up-down": chevronsUpDown,
  code,
  copy,
  download,
  "external-link": externalLink,
  "file-text": fileText,
  folder,
  "folder-input": folderInput,
  "folder-open": folderOpen,
  "folder-plus": folderPlus,
  highlighter,
  image,
  italic,
  "layout-grid": layoutGrid,
  lightbulb,
  link,
  list,
  "list-ordered": listOrdered,
  "list-todo": listTodo,
  "maximize-2": maximize2,
  menu,
  "minimize-2": minimize2,
  minus,
  moon,
  palette,
  "panel-bottom-open": panelBottomOpen,
  pin,
  plus,
  quote,
  redo,
  search,
  settings,
  star,
  strikethrough,
  sun,
  table,
  "trash-2": trash2,
  underline,
  undo,
  upload,
  x,
} as const satisfies Record<string, ImageAsset>;

export type IconName = keyof typeof LUCIDE_ICONS;

export function Icon(props: { name: IconName; size?: number; color?: string }) {
  const size = props.size ?? 14;
  return (
    <Image
      src={LUCIDE_ICONS[props.name]}
      style={{
        width: size,
        height: size,
        tintColor: props.color,
      }}
    />
  );
}
