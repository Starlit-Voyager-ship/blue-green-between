// 色板：唯一来源。
// 依据：docs/specs/001-三维交互场景/design.md·§7 材质与配色 = 「所有颜色 hex 写进 src/config/palette.js」
// 渲染代码里不许再写 hex 字面量，一律从这里取。

export const PALETTE = {
  // —— 场景 23 个色板值（C01–C23）——
  C01_water: '#9FB6C0',
  C01_waterNight: '#2E3A50',
  C02_waterGlow: '#D8C69A',
  C03_lawn: '#A8BB93',
  C04_habitat: '#8FA47C',
  C05_woodDeck: '#C7A87F',
  C06_woodDark: '#B08F6A',
  C07_paving: '#D7D3C8',
  C08_pavingLight: '#E4E1D8',
  C09_treeNative: '#7E9470',
  C10_treeOrnamental: '#9DB884',
  C11_shrub: '#8AA37A',
  C12_wetland: '#9CAE86',
  C13_lampPole: '#4A4F49',
  C13_lampShade: '#F2EFE4',
  C13_lampEmissive: '#FFEFC9',
  C14_pergola: '#BE9F78',
  C15_seat: '#C0A47E',
  C15_planter: '#CFC9BC',
  C15_sign: '#EFEDE4',
  C16_mall: '#DAD8D2',
  C16_cornice: '#BFBCB4',
  C16_glass: '#AEB6BC',
  C17_northBank: '#D2D6D1',
  C18_skyDay: '#DCE6EC',
  C19_sectionFill: '#E4E1D8',
  C19_sectionEdge: '#8A9BA6',
  C20_text: '#2B3A35',
  C20_line: '#7A8A83',
  C21_bridge: '#7FA6C4',
  C21_bridgeRail: '#E9EEF2',
  C22_lake: '#A9BCC4',
  C23_northBlock: '#D2D6D1',

  // 树木/构筑物细节色（避免渲染代码里散落 hex；与上面同色系，取设计稿既有的木色/灰）
  trunk: '#8A7A63',
  lakeFar: '#B7C6CC',

  // —— UI 色板（design.md §7 末表）——
  ui: {
    pageBg: '#FAFAF7',
    panelBg: '#FFFFFF',
    text: '#2B3A35',
    textSub: '#7A8A83',
    border: '#E2E2DC',
    primary: '#3F5B52',
    accent: '#C08A4E',
    hover: '#F2F3EF',
    active: '#E6E8E1',
    disabledBg: '#F5F5F2',
    disabledText: '#B0B4AC',
    // 参数组色点（design.md §6.2）
    groupVertical: '#C9B79C',
    groupPlanting: '#8FA98A',
    groupLight: '#D9B87C',
    groupPeople: '#B99A78',
    groupCamera: '#8A9BA6',
  },
};