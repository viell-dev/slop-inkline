// The default theme, with the version menu in the navigation bar and the
// banner above it, from versions.ts.

import type { Theme } from "vitepress";
import DefaultTheme from "vitepress/theme";
import { h } from "vue";
import { VersionBanner, VersionMenu } from "./versions.ts";
import "./style.css";

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      "layout-top": () => h(VersionBanner),
      "nav-bar-content-before": () => h(VersionMenu),
    }),
} satisfies Theme;
