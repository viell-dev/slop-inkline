// The version menu in the navigation bar, and the banner at the top of every
// guide but the latest release's, as docs/versions.md describes. The menu
// lists the versions in the list at the site's root, which the Pages workflow
// on main writes, so that a build of an earlier release series lists the
// versions deployed with it rather than those it was built with.

import { useData } from "vitepress";
import type { DefaultTheme } from "vitepress/theme";
import {
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  type VNode,
} from "vue";
import {
  fallbackGuides,
  guideLabel,
  guideListFile,
  guideNotice,
  parseGuideList,
  siteRoot,
  type GuideBuild,
  type GuideEntry,
} from "./guides.ts";

/** The default theme's settings, with the build's own version. */
export interface ThemeConfig extends DefaultTheme.Config {
  readonly guide: GuideBuild;
}

/** The versions listed at the site's root, or undefined if none can be read. */
async function readGuideList(): Promise<GuideEntry[] | undefined> {
  try {
    const response = await fetch(`${siteRoot}${guideListFile}`);
    if (!response.ok) return undefined;
    const json: unknown = await response.json();
    return parseGuideList(json);
  } catch {
    return undefined;
  }
}

/**
 * A button that shows the version the page describes and opens a list of
 * links to every version's guide. Each version is a site of its own, so the
 * links leave this one: `target="_self"` keeps VitePress's router from
 * looking for them among this build's pages.
 */
export const VersionMenu = defineComponent({
  name: "VersionMenu",
  setup() {
    const { theme } = useData<ThemeConfig>();
    const build = theme.value.guide;
    const label = guideLabel(build);
    const entries = ref<GuideEntry[]>(fallbackGuides(build));
    const open = ref(false);
    const container = ref<HTMLElement>();
    const button = ref<HTMLButtonElement>();
    const menuId = useId();

    const outside = (target: EventTarget | null): boolean =>
      !(target instanceof Node && container.value?.contains(target) === true);
    const closeOnOutsidePress = (event: PointerEvent): void => {
      if (outside(event.target)) open.value = false;
    };

    onMounted(() => {
      document.addEventListener("pointerdown", closeOnOutsidePress);
      void readGuideList().then((listed) => {
        if (listed !== undefined) entries.value = listed;
      });
    });
    onBeforeUnmount(() => {
      document.removeEventListener("pointerdown", closeOnOutsidePress);
    });

    return (): VNode =>
      h(
        "div",
        {
          ref: container,
          class: "inkline-versions",
          onKeydown: (event: KeyboardEvent) => {
            if (event.key !== "Escape" || !open.value) return;
            open.value = false;
            button.value?.focus();
          },
          onFocusout: (event: FocusEvent) => {
            if (outside(event.relatedTarget)) open.value = false;
          },
        },
        [
          h(
            "button",
            {
              ref: button,
              type: "button",
              class: "inkline-versions-button",
              "aria-label": `Guide version: ${label}`,
              "aria-expanded": open.value ? "true" : "false",
              "aria-controls": menuId,
              onClick: () => {
                open.value = !open.value;
              },
            },
            [
              h("span", label),
              h("span", {
                class: "vpi-chevron-down inkline-versions-icon",
                "aria-hidden": "true",
              }),
            ],
          ),
          h(
            "ul",
            { id: menuId, class: "inkline-versions-menu", hidden: !open.value },
            entries.value.map((entry) =>
              h("li", { key: entry.path }, [
                h(
                  "a",
                  {
                    href: `${siteRoot}${entry.path}`,
                    target: "_self",
                    "aria-current":
                      entry.path === build.path ? "true" : undefined,
                  },
                  entry.text,
                ),
              ]),
            ),
          ),
        ],
      );
  },
});

/**
 * The banner on the development version's guide and on an earlier release's,
 * which says what the guide describes and links to the latest release's. It
 * is in every page as built, so it shows without scripts.
 */
export const VersionBanner = defineComponent({
  name: "VersionBanner",
  setup() {
    const { theme } = useData<ThemeConfig>();
    const notice = guideNotice(theme.value.guide);
    return (): VNode | null =>
      notice === undefined
        ? null
        : h("div", { class: "inkline-version-banner", role: "note" }, [
            h("p", [
              h("strong", notice.title),
              " ",
              h("span", { class: "inkline-version-banner-detail" }, [
                notice.detail,
                " ",
              ]),
              h(
                "a",
                { href: siteRoot, target: "_self" },
                "Go to the latest release's guide",
              ),
            ]),
          ]);
  },
});
