(function (root, factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./cabinet-plan'));
  else root.CabinetSim = factory(root.CabinetPlan);
})(globalThis, function (Plan) {
  'use strict';

  function evaluate(model, plan, result, state) {
    const live = new Set();
    const alerts = [];
    const placedLinks = new Map(model.links.map(link => [link.id, link]));
    const isConnected = id => {
      const link = placedLinks.get(id);
      return link && Plan.connected(model, plan, link);
    };
    function feed(ids, powered, breakerClosed = true) {
      if (!powered) return false;
      for (let i = 0; i < ids.length; i++) {
        if (i === 1 && !breakerClosed) return false;
        if (!isConnected(ids[i])) {
          alerts.push({ type: 'open', text: 'Hở tuyến: ' + (placedLinks.get(ids[i])?.title || ids[i]) + '.' });
          return false;
        }
        live.add(ids[i]);
      }
      return true;
    }
    const evn = Boolean(state.evn);
    const eps = Boolean(state.eps);
    const gridOnline = feed(['grid-feed', 'grid-port'], evn, state.gridBreaker);
    if (evn && isConnected('grid-spd')) live.add('grid-spd');

    let source = null;
    let loadOnline = false;
    let amps = null;
    let kw = null;
    let volts = null;
    const available = { I: false, II: false };
    if (result.ats) {
      const normal = feed(['ats-grid-feed', 'ats-grid'], evn, state.normalBreaker);
      const backup = feed(['ats-eps-feed', 'ats-eps'], eps, state.backupBreaker);
      available.I = normal;
      available.II = backup;
      source = state.position === 'I' && normal ? 'EVN' : state.position === 'II' && backup ? 'EPS' : null;
      const beyondEps = source === 'EPS' && (
        (result.input.atsEpsAmps > 0 && result.ats.loadAmps > result.input.atsEpsAmps) ||
        (result.input.atsEpsKw > 0 && result.input.atsKw > result.input.atsEpsKw)
      );
      if (beyondEps) {
        alerts.push({ type: 'limit', text: 'Tải khai báo vượt giới hạn EPS. Mô phỏng ngắt đầu ra.' });
      } else {
        loadOnline = feed(['ats-out', 'ats-load'], Boolean(source), state.loadBreaker);
      }
      if (state.position !== '0' && !source) alerts.push({ type: 'open', text: 'Nguồn đang chọn chưa tới được ATS.' });
      if (loadOnline) {
        volts = result.input.voltage;
        amps = result.ats.loadAmps;
        kw = result.input.atsKw;
      } else volts = amps = kw = 0;
    }

    let mppts = 0;
    if (state.pv) {
      for (let i = 0; i < result.input.usedMppts; i++) {
        let anyString = false;
        for (let j = 0; j < result.input.parallel; j++) {
          const id = 'pv-' + i + '-' + j;
          const ids = result.input.parallel > 1 ? [id + '-fu', id + '-qs'] : [id + '-qs'];
          anyString = feed(ids, true) || anyString;
        }
        if (feed(['pv-out-' + i], anyString)) mppts++;
        if (anyString && isConnected('pv-spd-' + i)) live.add('pv-spd-' + i);
      }
    }
    const batteryOnline = Boolean(result.battery && feed(['bat-source', 'bat-inverter'], state.battery));
    for (const link of model.links) {
      if (link.cores.includes('PE') && !Plan.connected(model, plan, link)) {
        alerts.push({ type: 'open', text: 'Thiếu liên kết PE: ' + link.title + '.' });
      }
    }
    return { live, gridOnline, source, loadOnline, amps, kw, volts, mppts, batteryOnline, available, alerts };
  }

  return { evaluate };
});
