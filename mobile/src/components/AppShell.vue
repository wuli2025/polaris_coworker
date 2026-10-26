<template><div class="app-shell"><slot /></div></template>
<style scoped>
.app-shell { max-width: 760px; margin: 0 auto; height: calc(100dvh - var(--p-keyboard)); height: calc(100% - var(--p-keyboard)); display: flex; flex-direction: column; padding-top: var(--p-safe-top); overflow: hidden; position: relative; background: var(--p-bg); }
</style>
