import { createApp } from 'vue';
import App from './App.vue';
import { initViewport } from './core/viewport';
import './styles/tokens.css';
import './styles/base.css';
initViewport();
createApp(App).mount('#app');
