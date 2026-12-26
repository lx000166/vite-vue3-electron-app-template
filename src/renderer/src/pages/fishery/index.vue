<script setup lang="ts">
/**
 * 渔港 — 原作离线版预览页面（iframe 隔离）
 *
 * 路由：/fishery
 * 布局：header（返回标题栏 + 全屏内容区）
 * 用于与港景复刻页面并排切换对比视觉效果。
 *
 * 原版《太阳雨 · 汐見漁港》为单文件 three.js 场景（内联 r188），
 * 原样拷贝到 public/fishery-preview/index.html，由 iframe 独立运行，
 * 避免其全局变量、样式和渲染循环与当前 Vue 应用互相影响。
 */
definePage({
  meta: {
    layout: 'header',
    requiresAuth: true,
    addMenu: true,
    sort: 80,
    menuTitle: '渔港',
    menuIcon: 'ship',
    // 全屏 WebGL 页面只用淡入淡出，避免 transform 动画影响渲染
    transitionName: 'page-fade'
  }
})

/**
 * 原作离线版地址。
 *
 * 使用相对当前文档的路径：开发环境指向 dev server 根目录，
 * 生产环境（file:// 加载 out/renderer/index.html）指向打包后的
 * public 资源，避免绝对路径在 file:// 下解析到磁盘根目录。
 */
const previewUrl = './fishery-preview/index.html'
</script>

<!--
  渔港 — 原作离线版预览

  结构：
  - .fishery-page   全屏容器（no-drag 保证场景可交互）
  - iframe          加载 public/fishery-preview/index.html（原版单文件场景）

  说明：public 下的 HTML 不参与 Vite 编译，原样复制到构建产物。
-->
<template>
  <div class="fishery-page no-drag">
    <!-- ═══ 原作离线版（iframe 独立文档） ═══ -->
    <iframe class="fishery-frame" :src="previewUrl" title="太阳雨 · 汐見漁港（原版预览）"></iframe>
  </div>
</template>

<style scoped>
/* ── 页面容器：占满全屏 ─────────────────────────── */
.fishery-page {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  /* 与原作 body 背景一致，加载期间不出现闪白 */
  background: #d4f1f0;
}

/* ── 原作画布容器 ────────────────────────────────── */
.fishery-frame {
  display: block;
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  -webkit-app-region: no-drag;
}
</style>
