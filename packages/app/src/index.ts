import '@backstage/ui/css/styles.css';
import ReactDOM from 'react-dom/client';
import { createDemoApp } from './createDemoApp';

// `root` is defined by public/index.html, so it is always there
ReactDOM.createRoot(document.getElementById('root')!).render(
  createDemoApp().createRoot(),
);
