// Piloto de pruebas que derrapa (para tools/test/modos_logica.mjs y tools/test/modos.mjs, en Node y en el navegador):
// lleva el coche del jugador con el derrape asistido (veh.assist, game/vehicle.js) siguiendo al piloto automático
// (game/driver.js): al entrar en cada curva tira del freno de mano un instante y sostiene el volante hacia dentro
// mientras dura la curva (más volante cuanto más cerrada); al acabar la curva, o si el piloto pide girar al otro
// lado, suelta y endereza. Hace lo que haría un jugador que derrapa en todas las curvas sin enlazar a propósito.
//   const ctl = derrapador(driver, spec);   …   veh.step(ctl(veh, dt, coches), dt)
import { gripK } from '../../src/game/vehicle.js';

export function derrapador(drv, sp) {
  const c = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
  let tMano = 0, dir = 0, tFin = 0, espera = 0;
  return (veh, dt, E) => {
    const k = drv.control(veh, dt, E), v = veh.speed;
    const amax = sp.tyre.mu * gripK(v) * 9.81 * 1.1;
    const lim = Math.min(sp.steer.lock, Math.atan(sp.wb * amax / Math.max(v, 5) ** 2) * 1.5 + 0.135 + Math.abs(veh.slipAngle || 0) * 0.9);
    const quiere = k.angle / lim, a = Math.abs(k.angle), lado = Math.sign(k.angle);
    espera -= dt; tMano -= dt;
    if (!dir && a > 0.05 && v > 10 && espera <= 0) { dir = lado; tMano = 0.2; tFin = 0; }
    if (dir) {
      // la curva se acaba (o el piloto pide el otro lado un rato): se suelta
      tFin = a < 0.02 || lado === -dir ? tFin + dt : 0;
      if (tFin > 0.25 || (!veh.drifting && tMano < -0.4) || v < 8) { dir = 0; espera = 0.35; }
    }
    if (dir) {
      c.steer = dir * Math.min(1, 0.45 + a * 4);
      c.handbrake = tMano > 0; c.throttle = 0.9; c.brake = 0;
    } else {
      c.steer = Math.max(-1, Math.min(1, quiere)); c.handbrake = false; c.throttle = k.throttle; c.brake = k.brake;
    }
    return c;
  };
}
