import { ZONE_IDS } from '@caravan/content';
import { TEXELS_PER_METER } from '@caravan/shared';

// 렌더러는 M0-4에서 들어온다. 지금은 워크스페이스 연결만 확인한다.
const app = document.querySelector('#app');
if (!app) throw new Error('#app이 없다');
app.textContent = `caravan · ${ZONE_IDS.length} zones · ${TEXELS_PER_METER} texels/m`;
