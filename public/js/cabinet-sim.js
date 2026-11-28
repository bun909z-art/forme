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
    function within(id, amps, volts, fault = 0) {
      const spec = plan.deviceSpecs?.[id];
      if (!spec) return true;
      const failed = [
        spec.amps && amps > spec.amps ? 'dòng vượt ' + spec.amps + ' A' : '',
        spec.volts && volts > spec.volts ? 'điện áp vượt ' + spec.volts + ' V' : '',
        spec.interruptKa && fault > spec.interruptKa ? 'khả năng cắt thấp hơn ' + fault + ' kA' : ''
      ].filter(Boolean);
      if (failed.length) alerts.push({ type: 'limit',
        text: (spec.model || model.devices.find(part => part.id === id)?.label || id) + ': ' + failed.join(', ') + '.' });
      return failed.length === 0;
    }

    const evn = Boolean(state.evn);
    const eps = Boolean(state.eps);
    const voltsAc = result.input.voltage;
    const profile = result.input.demoProfile;
    const hour = Number.isInteger(state.hour) && state.hour >= 0 && state.hour <= 23 ? state.hour : 12;
    const demoPv = profile ? profile.pvHours[hour] : null;
    const gridAmps = demoPv === null ? result.metrics.acDesign : demoPv * 1000 /
      (voltsAc * result.input.pf * (result.input.phase === 3 ? Math.sqrt(3) : 1));
    const gridWithin = !evn || !state.gridBreaker || within('acBreaker-0', gridAmps, voltsAc, result.input.fault);
    const gridOnline = feed(['grid-feed', 'grid-port'], evn, state.gridBreaker && gridWithin);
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
        const demand = source && state.loadBreaker;
        const amps = result.ats.loadAmps;
        const branchId = source === 'EVN' ? 'atsGrid-0' : 'atsEps-0';
        const limits = !demand || [
          within(branchId, amps, voltsAc, source === 'EVN' ? result.input.fault : 0),
          within('atsSwitch-0', amps, voltsAc),
          within('atsLoad-0', amps, voltsAc)
        ].every(Boolean);
        loadOnline = feed(['ats-out', 'ats-load'], Boolean(source) && limits, state.loadBreaker);
      }
      if (state.position !== '0' && !source) alerts.push({ type: 'open', text: 'Nguồn đang chọn chưa tới được ATS.' });
      if (loadOnline) {
        volts = result.input.voltage;
        amps = result.ats.loadAmps;
        kw = result.input.atsKw;
      } else volts = amps = kw = 0;
    }

    let mppts = 0, operatingModules = 0;
    const moduleCounts = result.input.mpptModules || Array(result.input.usedMppts).fill(result.input.modules);
    const installedModules = moduleCounts.reduce((sum, count) => sum + count, 0) * result.input.parallel;
    if (state.pv && (demoPv === null || demoPv > 0)) {
      for (let i = 0; i < result.input.usedMppts; i++) {
        let activeStrings = 0;
        for (let j = 0; j < result.input.parallel; j++) {
          const id = 'pv-' + i + '-' + j;
          const ids = result.input.parallel > 1 ? [id + '-fu', id + '-qs'] : [id + '-qs'];
          if (feed(ids, true)) activeStrings++;
        }
        const coldVoc = moduleCounts[i] * result.input.voc * (1 + result.input.tolerance / 100) *
          (1 + result.input.vocTemp / 100 * (result.input.cold - 25));
        if (activeStrings && within('isolator-' + i, result.input.imp * activeStrings, coldVoc) && feed(['pv-out-' + i], true)) {
          mppts++;
          operatingModules += moduleCounts[i] * activeStrings;
        }
        if (activeStrings && isConnected('pv-spd-' + i)) live.add('pv-spd-' + i);
      }
    }
    const batteryOnline = Boolean(result.battery && state.battery &&
      within('batteryFuse-0', result.input.batAmps, result.input.batMax) && feed(['bat-source', 'bat-inverter'], true));
    const pvKw = demoPv === null ? null : demoPv * operatingModules / Math.max(1, installedModules);
    for (const link of model.links) {
      if (link.cores.includes('PE') && !Plan.connected(model, plan, link)) {
        alerts.push({ type: 'open', text: 'Thiếu liên kết PE: ' + link.title + '.' });
      }
    }
    return { live, gridOnline, source, loadOnline, amps, kw, volts, mppts, pvKw, batteryOnline, available, alerts };
  }

  return { evaluate };
});
