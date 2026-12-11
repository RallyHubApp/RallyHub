import config from './vite.tournival.config.mjs';
export default {...config,publicDir:false,build:{outDir:'/tmp/rallyhub-social-brand-build',emptyOutDir:true,rollupOptions:{input:'e2e/socialTournivalBrandPreview.html'}}};
