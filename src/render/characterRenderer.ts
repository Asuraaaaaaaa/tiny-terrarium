import type { MerchantShip, Pet, PetCoat, SkyCraft, Villager, WildBeast, Wildlife } from '../world/types';

export function drawVillager(
  ctx: CanvasRenderingContext2D,
  v: Villager,
  sx: number,
  sy: number,
  scale: number,
  isSelected: boolean,
  isRaining = false,
  weddingRole: 'none' | 'bride' | 'groom' = 'none',
): void {
  const stageScale = v.stage === 'child' ? 0.74 : 1.04;
  const s = scale * stageScale;
  const moving =
    v.path.length > 0 || v.task === 'wander' || v.task === 'flee' || v.task === 'chase_beast';
  const bounce =
    v.task === 'celebrate' || v.task === 'attend_ceremony'
      ? Math.abs(Math.sin(v.animPhase * 1.8)) * 3.4 * s
      : moving
        ? Math.abs(Math.sin(v.animPhase * 1.35)) * 2.2 * s
        : Math.sin(v.animPhase * 0.65) * 0.45 * s;

  const y = sy - bounce;
  const dir = v.facing;
  const app = v.appearance;

  // Soft warm ground ambient occlusion shadow
  ctx.fillStyle = 'rgba(18, 26, 32, 0.3)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 1.3 * scale, 5.4 * s, 2.6 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isSelected) {
    ctx.strokeStyle = 'rgba(255, 228, 138, 0.96)';
    ctx.lineWidth = 1.9 * scale;
    ctx.beginPath();
    ctx.ellipse(sx, sy + 1.3 * scale, 8.6 * scale, 4.3 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Optional traveler backpack behind torso
  if (app.accessory === 'backpack' && weddingRole === 'none') {
    ctx.fillStyle = '#8b5d3b';
    ctx.strokeStyle = '#53351e';
    ctx.lineWidth = 0.7 * s;
    ctx.beginPath();
    ctx.roundRect(sx - dir * 5.0 * s - 1.8 * s, y - 9.0 * s, 3.6 * s, 5.4 * s, 1.4 * s);
    ctx.fill();
    ctx.stroke();
  }

  // Flowing cloak behind body
  if (app.outfitStyle === 'cloak' && weddingRole === 'none') {
    const flutter = Math.sin(v.animPhase * 1.8) * 1.1 * s;
    ctx.fillStyle = app.accentColor;
    ctx.beginPath();
    ctx.moveTo(sx - 3.2 * s, y - 9.2 * s);
    ctx.lineTo(sx + 3.2 * s, y - 9.2 * s);
    ctx.lineTo(sx + 5.2 * s - dir * 1.2 * s + flutter, y - 1.2 * s);
    ctx.lineTo(sx - 5.2 * s - dir * 1.2 * s + flutter, y - 1.2 * s);
    ctx.closePath();
    ctx.fill();
  }

  // Back long hair layers (long_wavy / ponytail / twin_buns)
  const hairCol = v.stage === 'elder' ? '#e4e7ee' : v.hairColor;
  if (app.hairStyle === 'long_wavy') {
    ctx.fillStyle = hairCol;
    ctx.beginPath();
    ctx.roundRect(sx - 4.1 * s, y - 13.5 * s, 8.2 * s, 7.6 * s, 3.2 * s);
    ctx.fill();
  } else if (app.hairStyle === 'ponytail') {
    const sway = Math.sin(v.animPhase * 1.6) * 0.9 * s;
    ctx.fillStyle = hairCol;
    ctx.beginPath();
    ctx.ellipse(sx - dir * 4.3 * s + sway, y - 11.4 * s, 1.9 * s, 3.4 * s, dir * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Feet & tiny boots
  const stride = moving ? Math.sin(v.animPhase * 1.35) * 2.0 * s : 0;
  ctx.fillStyle = '#3f312c';
  ctx.beginPath();
  ctx.ellipse(sx - 1.8 * s + stride, y - 0.8 * s, 1.6 * s, 1.1 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(sx + 1.8 * s - stride, y - 0.8 * s, 1.6 * s, 1.1 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main body garment (Wedding gown / groom suit / custom outfit styles!)
  const bodyColor =
    weddingRole === 'bride'
      ? '#fff7f8'
      : weddingRole === 'groom'
        ? '#2e3748'
        : v.tunicColor;
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  if (weddingRole === 'bride' || app.outfitStyle === 'hanfu') {
    // Graceful flared robe / wedding dress silhouette
    ctx.moveTo(sx - 3.3 * s, y - 9.6 * s);
    ctx.lineTo(sx + 3.3 * s, y - 9.6 * s);
    ctx.lineTo(sx + 5.1 * s, y - 1.1 * s);
    ctx.lineTo(sx - 5.1 * s, y - 1.1 * s);
    ctx.closePath();
  } else {
    ctx.roundRect(sx - 3.9 * s, y - 9.6 * s, 7.8 * s, 8.6 * s, 3.0 * s);
  }
  ctx.fill();
  ctx.strokeStyle = 'rgba(34, 24, 20, 0.28)';
  ctx.lineWidth = 0.7 * s;
  ctx.stroke();

  // Outfit inner details for strong visual variety
  if (weddingRole === 'groom') {
    // Crisp white shirt triangle + crimson bow tie
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(sx - 1.5 * s, y - 9.4 * s);
    ctx.lineTo(sx + 1.5 * s, y - 9.4 * s);
    ctx.lineTo(sx, y - 5.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e04f58';
    ctx.fillRect(sx - 1.6 * s, y - 8.7 * s, 3.2 * s, 1.2 * s);
  } else if (weddingRole === 'bride') {
    // Pink ribbon sash + held bouquet
    ctx.fillStyle = '#f598b5';
    ctx.fillRect(sx - 3.4 * s, y - 6.0 * s, 6.8 * s, 1.4 * s);
    // Mini rose bouquet
    ctx.fillStyle = '#ff6d94';
    ctx.beginPath();
    ctx.arc(sx + dir * 3.4 * s, y - 5.6 * s, 1.9 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#73b868';
    ctx.beginPath();
    ctx.arc(sx + dir * 2.5 * s, y - 4.7 * s, 1.1 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (app.outfitStyle === 'apron') {
    ctx.fillStyle = '#faf2e1';
    ctx.beginPath();
    ctx.roundRect(sx - 2.4 * s, y - 7.6 * s, 4.8 * s, 5.8 * s, 1.2 * s);
    ctx.fill();
  } else if (app.outfitStyle === 'hanfu') {
    // Cross-collar trim + waist sash
    ctx.strokeStyle = app.accentColor;
    ctx.lineWidth = 1.1 * s;
    ctx.beginPath();
    ctx.moveTo(sx - 2.2 * s, y - 9.2 * s);
    ctx.lineTo(sx + 1.8 * s, y - 5.5 * s);
    ctx.stroke();
    ctx.fillStyle = app.accentColor;
    ctx.fillRect(sx - 3.5 * s, y - 5.5 * s, 7.0 * s, 1.4 * s);
  } else if (app.outfitStyle === 'overalls') {
    ctx.fillStyle = '#4c6d8a';
    ctx.fillRect(sx - 3.2 * s, y - 5.2 * s, 6.4 * s, 4.1 * s);
    ctx.fillRect(sx - 2.3 * s, y - 8.8 * s, 1.1 * s, 3.8 * s);
    ctx.fillRect(sx + 1.2 * s, y - 8.8 * s, 1.1 * s, 3.8 * s);
  } else if (app.outfitStyle === 'vest') {
    ctx.fillStyle = app.accentColor;
    ctx.fillRect(sx - 3.5 * s, y - 9.1 * s, 2.2 * s, 6.2 * s);
    ctx.fillRect(sx + 1.3 * s, y - 9.1 * s, 2.2 * s, 6.2 * s);
  } else {
    // Tunic leather belt with brass buckle
    ctx.fillStyle = '#5c412c';
    ctx.fillRect(sx - 3.8 * s, y - 4.8 * s, 7.6 * s, 1.2 * s);
    ctx.fillStyle = '#ecc566';
    ctx.fillRect(sx - 0.8 * s, y - 4.9 * s, 1.6 * s, 1.4 * s);
  }

  // Cozy knit scarf around neck
  if (app.accessory === 'scarf' && weddingRole === 'none') {
    ctx.fillStyle = app.accentColor;
    ctx.beginPath();
    ctx.roundRect(sx - 3.5 * s, y - 10.1 * s, 7.0 * s, 2.1 * s, 1.0 * s);
    ctx.fill();
    ctx.fillRect(sx + dir * 1.5 * s, y - 8.8 * s, 1.7 * s, 3.5 * s);
  }

  // Swing arms
  const armSwing = moving ? Math.sin(v.animPhase * 1.35) * 1.5 * s : 0;
  ctx.fillStyle = v.skinColor;
  ctx.beginPath();
  ctx.arc(sx - 4.2 * s, y - 5.4 * s - armSwing * 0.5, 1.25 * s, 0, Math.PI * 2);
  ctx.arc(sx + 4.2 * s, y - 5.4 * s + armSwing * 0.5, 1.25 * s, 0, Math.PI * 2);
  ctx.fill();

  // Head with subtle storybook outline
  ctx.fillStyle = v.illness !== 'none' ? '#e7d8c6' : v.skinColor;
  ctx.beginPath();
  ctx.arc(sx, y - 12.8 * s, 3.7 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(66, 44, 34, 0.24)';
  ctx.lineWidth = 0.65 * s;
  ctx.stroke();

  // Soft rosy cheeks (blush)
  if (app.blush && v.illness === 'none') {
    ctx.fillStyle = 'rgba(244, 134, 144, 0.42)';
    ctx.beginPath();
    ctx.ellipse(sx + dir * 0.5 * s - 1.9 * s, y - 11.4 * s, 0.9 * s, 0.55 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(sx + dir * 0.5 * s + 1.9 * s, y - 11.4 * s, 0.9 * s, 0.55 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distinct expressive hairstyles!
  ctx.fillStyle = hairCol;
  ctx.beginPath();
  ctx.arc(sx, y - 13.4 * s, 3.85 * s, Math.PI * 0.92, Math.PI * 2.08);
  ctx.fill();
  if (app.hairStyle === 'bun') {
    ctx.beginPath();
    ctx.arc(sx - dir * 0.8 * s, y - 17.2 * s, 2.0 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (app.hairStyle === 'twin_buns') {
    ctx.beginPath();
    ctx.arc(sx - 3.3 * s, y - 16.0 * s, 1.75 * s, 0, Math.PI * 2);
    ctx.arc(sx + 3.3 * s, y - 16.0 * s, 1.75 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (app.hairStyle === 'bob') {
    ctx.beginPath();
    ctx.ellipse(sx - 3.3 * s, y - 12.4 * s, 1.3 * s, 2.6 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(sx + 3.3 * s, y - 12.4 * s, 1.3 * s, 2.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (app.hairStyle === 'curly') {
    ctx.beginPath();
    ctx.arc(sx - 2.6 * s, y - 15.8 * s, 1.8 * s, 0, Math.PI * 2);
    ctx.arc(sx, y - 16.6 * s, 2.0 * s, 0, Math.PI * 2);
    ctx.arc(sx + 2.6 * s, y - 15.8 * s, 1.8 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes with tiny specular highlight
  const eyeOff = dir * 1.15 * s;
  ctx.fillStyle = '#241e22';
  ctx.beginPath();
  ctx.arc(sx + eyeOff - 0.95 * s, y - 12.4 * s, 0.62 * s, 0, Math.PI * 2);
  ctx.arc(sx + eyeOff + 1.05 * s, y - 12.4 * s, 0.62 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(sx + eyeOff - 1.1 * s, y - 12.6 * s, 0.22 * s, 0, Math.PI * 2);
  ctx.arc(sx + eyeOff + 0.9 * s, y - 12.6 * s, 0.22 * s, 0, Math.PI * 2);
  ctx.fill();

  // Round scholar/artisan glasses
  if (app.accessory === 'glasses') {
    ctx.strokeStyle = '#d4a652';
    ctx.lineWidth = 0.65 * s;
    ctx.beginPath();
    ctx.arc(sx + eyeOff - 0.95 * s, y - 12.4 * s, 1.1 * s, 0, Math.PI * 2);
    ctx.arc(sx + eyeOff + 1.05 * s, y - 12.4 * s, 1.1 * s, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Elder or mature beard
  if (app.accessory === 'beard') {
    ctx.fillStyle = hairCol;
    ctx.beginPath();
    ctx.arc(sx + dir * 0.6 * s, y - 10.2 * s, 1.9 * s, 0, Math.PI);
    ctx.fill();
  }

  // Bridal translucent veil!
  if (weddingRole === 'bride') {
    ctx.fillStyle = 'rgba(255, 252, 255, 0.72)';
    ctx.beginPath();
    ctx.moveTo(sx - 3.5 * s, y - 16.0 * s);
    ctx.lineTo(sx + 3.5 * s, y - 16.0 * s);
    ctx.lineTo(sx + 6.4 * s - dir * 1.5 * s, y - 4.5 * s);
    ctx.lineTo(sx - 6.4 * s - dir * 1.5 * s, y - 4.5 * s);
    ctx.closePath();
    ctx.fill();
    // Floral wedding tiara
    ctx.fillStyle = '#ff9bb8';
    ctx.beginPath();
    ctx.arc(sx - 1.8 * s, y - 16.3 * s, 1.0 * s, 0, Math.PI * 2);
    ctx.arc(sx, y - 16.7 * s, 1.1 * s, 0, Math.PI * 2);
    ctx.arc(sx + 1.8 * s, y - 16.3 * s, 1.0 * s, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Role headgear or personal headwear accessories
    if (v.role === 'farmer' && v.stage !== 'child') {
      ctx.fillStyle = '#e8c468';
      ctx.beginPath();
      ctx.ellipse(sx, y - 15.2 * s, 6.0 * s, 2.1 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, y - 15.9 * s, 2.8 * s, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#c85b4c';
      ctx.lineWidth = 0.9 * s;
      ctx.beginPath();
      ctx.moveTo(sx - 2.8 * s, y - 15.8 * s);
      ctx.lineTo(sx + 2.8 * s, y - 15.8 * s);
      ctx.stroke();
    } else if (v.role === 'healer') {
      ctx.fillStyle = '#40a878';
      ctx.fillRect(sx - 3.0 * s, y - 15.5 * s, 6.0 * s, 1.5 * s);
    } else if (v.role === 'guard') {
      ctx.fillStyle = '#536275';
      ctx.beginPath();
      ctx.arc(sx, y - 15.2 * s, 3.7 * s, Math.PI, 0);
      ctx.fill();
      // Guard torch
      const tx = sx + dir * 4.8 * s;
      ctx.strokeStyle = '#6c492d';
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.moveTo(tx, y - 4 * s);
      ctx.lineTo(tx, y - 11.5 * s);
      ctx.stroke();
      ctx.fillStyle = '#ff9d3b';
      ctx.beginPath();
      ctx.arc(tx, y - 12.5 * s, 2.0 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (v.role === 'engineer') {
      ctx.fillStyle = '#d9a44a';
      ctx.beginPath();
      ctx.arc(sx - 1.4 * s, y - 15.4 * s, 1.35 * s, 0, Math.PI * 2);
      ctx.arc(sx + 1.4 * s, y - 15.4 * s, 1.35 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9fe2ff';
      ctx.beginPath();
      ctx.arc(sx - 1.4 * s, y - 15.4 * s, 0.75 * s, 0, Math.PI * 2);
      ctx.arc(sx + 1.4 * s, y - 15.4 * s, 0.75 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (v.role === 'scholar') {
      ctx.fillStyle = '#485d87';
      ctx.beginPath();
      ctx.moveTo(sx - 3.9 * s, y - 14.9 * s);
      ctx.lineTo(sx + 3.9 * s, y - 14.9 * s);
      ctx.lineTo(sx - dir * 1.4 * s, y - 19.8 * s);
      ctx.closePath();
      ctx.fill();
    } else if (app.accessory === 'flower_crown') {
      const cols = ['#ff92b4', '#ffe278', '#b89cff', '#ff92b4'];
      cols.forEach((c, idx) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(sx - 2.4 * s + idx * 1.6 * s, y - 15.6 * s, 1.05 * s, 0, Math.PI * 2);
        ctx.fill();
      });
    } else if (app.accessory === 'beret') {
      ctx.fillStyle = app.accentColor;
      ctx.beginPath();
      ctx.ellipse(sx - dir * 0.6 * s, y - 16.0 * s, 4.3 * s, 1.9 * s, -0.18 * dir, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Elder walking cane
  if (v.stage === 'elder') {
    ctx.strokeStyle = '#7a5638';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(sx + dir * 4.4 * s, y - 0.5 * s);
    ctx.lineTo(sx + dir * 4.4 * s, y - 8.2 * s);
    ctx.stroke();
  }

  // Master craftsman subtle golden star halo
  if (v.skillXp >= 100 && v.illness === 'none') {
    ctx.fillStyle = 'rgba(255, 224, 120, 0.92)';
    ctx.beginPath();
    ctx.arc(sx, y - 19.6 * s, 1.45 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Illness visual indicator
  if (v.illness !== 'none') {
    ctx.strokeStyle = v.illness === 'injured' ? '#f2796b' : '#8ee0d0';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.ellipse(sx, y - 18.6 * s, 4.2 * s, 1.6 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Carried resources
  if (v.carrying) {
    const cx = sx + dir * 4.0 * s;
    const cy = y - 6.6 * s;
    ctx.fillStyle =
      v.carrying.type === 'wood'
        ? '#8b5e3c'
        : v.carrying.type === 'stone'
          ? '#9ea6ae'
          : v.carrying.type === 'herbs'
            ? '#64bd78'
            : '#ecc258';
    ctx.beginPath();
    ctx.roundRect(cx - 2.5 * s, cy - 1.9 * s, 5.0 * s, 3.4 * s, 1.1 * s);
    ctx.fill();
  }

  // Hobby props when villager is enjoying their personal hobby!
  if (v.task === 'hobby') {
    if (v.hobby === 'fishing') {
      ctx.strokeStyle = '#9c7742';
      ctx.lineWidth = 1.2 * s;
      ctx.beginPath();
      ctx.moveTo(sx + dir * 2.5 * s, y - 5.5 * s);
      ctx.lineTo(sx + dir * 13 * s, y - 14 * s);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(225, 244, 255, 0.75)';
      ctx.lineWidth = 0.7 * s;
      ctx.beginPath();
      ctx.moveTo(sx + dir * 13 * s, y - 14 * s);
      ctx.lineTo(sx + dir * 13.5 * s, y + 2 * s);
      ctx.stroke();
      ctx.fillStyle = '#eb5e4b';
      ctx.beginPath();
      ctx.arc(sx + dir * 13.5 * s, y + 1.5 * s, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (v.hobby === 'music') {
      const strum = Math.sin(v.animPhase * 4) * 0.6 * s;
      ctx.fillStyle = '#c97e3e';
      ctx.beginPath();
      ctx.ellipse(sx + dir * 2.4 * s, y - 5.2 * s + strum, 2.9 * s, 2.2 * s, dir * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5e3920';
      ctx.lineWidth = 1.2 * s;
      ctx.beginPath();
      ctx.moveTo(sx + dir * 2.4 * s, y - 5.2 * s + strum);
      ctx.lineTo(sx - dir * 3.4 * s, y - 8.4 * s + strum);
      ctx.stroke();
    } else if (v.hobby === 'painting') {
      const ex = sx + dir * 7.2 * s;
      ctx.strokeStyle = '#7d5636';
      ctx.lineWidth = 1.1 * s;
      ctx.beginPath();
      ctx.moveTo(ex - 2 * s, y);
      ctx.lineTo(ex, y - 10.5 * s);
      ctx.lineTo(ex + 2 * s, y);
      ctx.stroke();
      ctx.fillStyle = '#faf5e8';
      ctx.fillRect(ex - 2.8 * s, y - 9.8 * s, 5.6 * s, 4.6 * s);
      ctx.fillStyle = '#73b36e';
      ctx.fillRect(ex - 2.1 * s, y - 6.9 * s, 4.2 * s, 1.4 * s);
      ctx.fillStyle = '#79bde0';
      ctx.fillRect(ex - 2.1 * s, y - 9.0 * s, 4.2 * s, 1.9 * s);
    } else if (v.hobby === 'stargazing') {
      const tx = sx + dir * 6.8 * s;
      ctx.strokeStyle = '#6c5138';
      ctx.lineWidth = 1.0 * s;
      ctx.beginPath();
      ctx.moveTo(tx - 2 * s, y);
      ctx.lineTo(tx, y - 7 * s);
      ctx.lineTo(tx + 2 * s, y);
      ctx.stroke();
      ctx.strokeStyle = '#d9a94e';
      ctx.lineWidth = 2.0 * s;
      ctx.beginPath();
      ctx.moveTo(tx - dir * 1.5 * s, y - 6.5 * s);
      ctx.lineTo(tx + dir * 4.5 * s, y - 10.5 * s);
      ctx.stroke();
    }
  }

  // Cozy colorful umbrella when it's raining!
  if (isRaining && v.task !== 'rest_sick') {
    const ux = sx + dir * 1.2 * s;
    const uy = y - 19.2 * s;
    ctx.strokeStyle = '#5c402c';
    ctx.lineWidth = 1.1 * s;
    ctx.beginPath();
    ctx.moveTo(ux, y - 9 * s);
    ctx.lineTo(ux, uy - 1 * s);
    ctx.stroke();

    const uColors = ['#e06a5a', '#e8b959', '#5fa4b8', '#d97ea4', '#72ab74'];
    const uCol = uColors[v.name.charCodeAt(0) % uColors.length];
    ctx.fillStyle = uCol;
    ctx.beginPath();
    ctx.arc(ux, uy + 1.5 * s, 6.5 * s, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.beginPath();
    ctx.arc(ux - 1.5 * s, uy + 0.5 * s, 3.3 * s, Math.PI, Math.PI * 1.85);
    ctx.fill();
  }
}

const PET_COLORS: Record<PetCoat, { body: string; accent: string; ear: string; patch?: string }> = {
  orange_tabby: { body: '#eb9b46', accent: '#fff2d8', ear: '#c77226', patch: '#c96f22' },
  calico: { body: '#faf6ee', accent: '#e3803b', ear: '#3a3438', patch: '#38333a' },
  tuxedo: { body: '#2b303a', accent: '#f7f8fa', ear: '#1f232b' },
  cream_cat: { body: '#f5ead8', accent: '#a8876b', ear: '#8a6b52', patch: '#9b7b60' },
  shiba: { body: '#e09648', accent: '#fcf4e3', ear: '#bd722a' },
  corgi: { body: '#de8c42', accent: '#ffffff', ear: '#ba6c28' },
  golden: { body: '#e8c16c', accent: '#faebc2', ear: '#c99b44' },
  spotted_dog: { body: '#f6f2e8', accent: '#5a493f', ear: '#473830', patch: '#5a493f' },
};

export function drawPet(
  ctx: CanvasRenderingContext2D,
  pet: Pet,
  sx: number,
  sy: number,
  scale: number,
  isSelected: boolean,
): void {
  const s = scale * 1.08;
  const col = PET_COLORS[pet.coat];
  const isNap = pet.state === 'nap';
  const hop = isNap
    ? 0
    : pet.state === 'bark_beast' || pet.state === 'play'
      ? Math.abs(Math.sin(pet.phase * 1.8)) * 2.8 * s
      : Math.abs(Math.sin(pet.phase)) * 1.0 * s;
  const y = sy - hop;
  const dir = pet.facing;

  // Ground shadow
  ctx.fillStyle = 'rgba(20, 28, 34, 0.26)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 0.9 * s, 4.8 * s, 2.2 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isSelected) {
    ctx.strokeStyle = 'rgba(255, 224, 130, 0.96)';
    ctx.lineWidth = 1.7 * s;
    ctx.beginPath();
    ctx.ellipse(sx, sy + 0.9 * s, 7.2 * s, 3.5 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (isNap) {
    // Fluffy curled sleeping ball with tucked tail & tiny ear
    ctx.fillStyle = col.body;
    ctx.beginPath();
    ctx.ellipse(sx, y - 2.2 * s, 4.6 * s, 2.8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40, 30, 24, 0.24)';
    ctx.lineWidth = 0.65 * s;
    ctx.stroke();
    ctx.fillStyle = col.accent;
    ctx.beginPath();
    ctx.arc(sx + dir * 1.6 * s, y - 2.3 * s, 1.9 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col.ear;
    ctx.beginPath();
    ctx.arc(sx + dir * 2.2 * s, y - 4.1 * s, 0.9 * s, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Breed-specific body dimensions & leg height!
  const isCorgi = pet.coat === 'corgi';
  const isGolden = pet.coat === 'golden';
  const isShiba = pet.coat === 'shiba';
  const isChonkyOrange = pet.coat === 'orange_tabby';

  const bodyW = isCorgi ? 5.2 : isGolden ? 5.0 : isChonkyOrange ? 4.4 : pet.species === 'dog' ? 4.5 : 3.9;
  const bodyH = isCorgi ? 2.3 : isChonkyOrange ? 2.9 : isGolden ? 2.8 : 2.5;
  const legH = isCorgi ? 1.1 : isGolden ? 2.3 : 1.7;
  const stride = Math.sin(pet.phase * 1.8) * 1.1 * s;

  // Tail (curled shiba tail, fluffy golden tail, stubby corgi heart tail, graceful curved cat tail!)
  const tailWag = Math.sin(pet.phase * (pet.species === 'dog' ? 3.8 : 1.5)) * 2.2 * s;
  ctx.strokeStyle = col.body;
  ctx.lineWidth = (isGolden || pet.coat === 'cream_cat' ? 2.2 : 1.5) * s;
  ctx.lineCap = 'round';
  if (isCorgi) {
    ctx.fillStyle = col.accent;
    ctx.beginPath();
    ctx.arc(sx - dir * (bodyW - 0.2) * s, y - (legH + 2.1) * s, 1.5 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (isShiba) {
    ctx.beginPath();
    ctx.arc(sx - dir * (bodyW - 0.5) * s, y - (legH + 3.6) * s, 1.8 * s, 0, Math.PI * 1.6);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(sx - dir * (bodyW - 0.8) * s, y - (legH + 1.8) * s);
    ctx.quadraticCurveTo(
      sx - dir * (bodyW + 1.8) * s,
      y - (pet.species === 'cat' ? 6.8 : 5.4) * s + tailWag * 0.45,
      sx - dir * (bodyW + 0.9) * s + tailWag * 0.45,
      y - (pet.species === 'cat' ? 8.3 : 6.4) * s,
    );
    ctx.stroke();
  }

  // Four animated tiny paws (white socks on tuxedo/corgi!)
  ctx.fillStyle = pet.coat === 'tuxedo' || isCorgi ? '#ffffff' : col.body;
  ctx.beginPath();
  ctx.roundRect(sx - 2.5 * s + stride, y - legH * s - 0.8 * s, 1.3 * s, legH * s + 0.9 * s, 0.6 * s);
  ctx.roundRect(sx + 1.4 * s - stride, y - legH * s - 0.8 * s, 1.3 * s, legH * s + 0.9 * s, 0.6 * s);
  ctx.fill();

  // Torso
  const torsoY = y - (legH + 1.9) * s;
  ctx.fillStyle = col.body;
  ctx.beginPath();
  ctx.ellipse(sx, torsoY, bodyW * s, bodyH * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(38, 28, 22, 0.24)';
  ctx.lineWidth = 0.65 * s;
  ctx.stroke();

  // Coat-specific distinctive fur markings!
  if (pet.coat === 'orange_tabby') {
    ctx.strokeStyle = col.patch!;
    ctx.lineWidth = 0.95 * s;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(sx + i * 1.5 * s, torsoY - bodyH * 0.85 * s);
      ctx.lineTo(sx + i * 1.5 * s - dir * 0.4 * s, torsoY - 0.2 * s);
      ctx.stroke();
    }
  } else if (pet.coat === 'calico') {
    ctx.fillStyle = col.accent;
    ctx.beginPath();
    ctx.ellipse(sx - dir * 1.1 * s, torsoY - 0.8 * s, 1.7 * s, 1.3 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col.patch!;
    ctx.beginPath();
    ctx.ellipse(sx + dir * 1.3 * s, torsoY - 0.5 * s, 1.4 * s, 1.1 * s, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (pet.coat === 'spotted_dog') {
    ctx.fillStyle = col.patch!;
    ctx.beginPath();
    ctx.arc(sx - dir * 1.3 * s, torsoY - 0.6 * s, 1.3 * s, 0, Math.PI * 2);
    ctx.arc(sx + dir * 0.9 * s, torsoY + 0.2 * s, 1.0 * s, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Soft cream chest/belly floof
    ctx.fillStyle = col.accent;
    ctx.beginPath();
    ctx.ellipse(sx + dir * 1.2 * s, torsoY + 0.5 * s, 2.3 * s, 1.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Adopted collar ribbon + tiny gold bell!
  if (pet.status === 'adopted') {
    ctx.strokeStyle = pet.species === 'dog' ? '#df554b' : '#e8ad3f';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(sx + dir * 2.2 * s, torsoY - 1.5 * s);
    ctx.lineTo(sx + dir * 2.8 * s, torsoY + 1.0 * s);
    ctx.stroke();
    ctx.fillStyle = '#ffe578';
    ctx.beginPath();
    ctx.arc(sx + dir * 3.1 * s, torsoY + 1.1 * s, 0.85 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Head
  const hx = sx + dir * (bodyW - 0.7) * s;
  const hy = torsoY - 2.1 * s;
  const headR = pet.species === 'dog' ? 2.7 : 2.55;
  ctx.fillStyle = col.body;
  ctx.beginPath();
  ctx.arc(hx, hy, headR * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(38, 28, 22, 0.22)';
  ctx.lineWidth = 0.6 * s;
  ctx.stroke();

  // Cream/ragdoll face mask or shiba white cheeks
  if (pet.coat === 'cream_cat') {
    ctx.fillStyle = col.patch!;
    ctx.beginPath();
    ctx.ellipse(hx + dir * 0.9 * s, hy + 0.2 * s, 1.5 * s, 1.2 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (isShiba || isCorgi) {
    ctx.fillStyle = '#fff9eb';
    ctx.beginPath();
    ctx.ellipse(hx + dir * 0.9 * s, hy + 0.7 * s, 1.7 * s, 1.2 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Breed-accurate ears!
  ctx.fillStyle = col.ear;
  if (pet.species === 'cat' || isShiba || isCorgi) {
    const earH = isCorgi ? 4.4 : 3.9;
    ctx.beginPath();
    ctx.moveTo(hx - 1.7 * s, hy - 1.5 * s);
    ctx.lineTo(hx - 2.2 * s, hy - earH * s);
    ctx.lineTo(hx - 0.2 * s, hy - 2.1 * s);
    ctx.moveTo(hx + 0.3 * s, hy - 2.1 * s);
    ctx.lineTo(hx + 2.0 * s, hy - earH * s);
    ctx.lineTo(hx + 2.0 * s, hy - 1.5 * s);
    ctx.fill();
    // Cute pink inner ear!
    ctx.fillStyle = 'rgba(255, 174, 188, 0.72)';
    ctx.beginPath();
    ctx.arc(hx - 1.2 * s, hy - 2.4 * s, 0.55 * s, 0, Math.PI * 2);
    ctx.arc(hx + 1.2 * s, hy - 2.4 * s, 0.55 * s, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Floppy silky ears for golden & spotted dog
    ctx.beginPath();
    ctx.ellipse(hx - dir * 1.4 * s, hy + 0.2 * s, 1.25 * s, 2.2 * s, 0.22 * dir, 0, Math.PI * 2);
    ctx.fill();
  }

  // Expressive eyes & cute button nose
  ctx.fillStyle = pet.coat === 'cream_cat' ? '#4998d6' : '#201c1f';
  ctx.beginPath();
  ctx.arc(hx + dir * 1.0 * s, hy - 0.3 * s, 0.62 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(hx + dir * 0.85 * s, hy - 0.5 * s, 0.22 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pet.species === 'cat' ? '#e88b98' : '#2c2422';
  ctx.beginPath();
  ctx.arc(hx + dir * 2.2 * s, hy + 0.35 * s, 0.48 * s, 0, Math.PI * 2);
  ctx.fill();
}

export function drawWildBeast(
  ctx: CanvasRenderingContext2D,
  beast: WildBeast,
  sx: number,
  sy: number,
  scale: number,
): void {
  const s = scale * 1.06;
  const hop = Math.abs(Math.sin(beast.phase * 1.6)) * 2.2 * s;
  const y = sy - hop;
  const stride = Math.sin(beast.phase * 2.2) * 1.8 * s;

  ctx.fillStyle = 'rgba(18, 22, 30, 0.32)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 1.2 * s, 6.8 * s, 3.2 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  if (beast.kind === 'wolf') {
    // Bushy wolf tail
    ctx.strokeStyle = '#3b4250';
    ctx.lineWidth = 2.6 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx - 5.8 * s, y - 4.5 * s);
    ctx.quadraticCurveTo(sx - 10 * s, y - 6.8 * s, sx - 9.2 * s, y - 3.6 * s);
    ctx.stroke();

    // Running legs
    ctx.strokeStyle = '#3a414e';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(sx - 3.5 * s, y - 3.5 * s);
    ctx.lineTo(sx - 4.2 * s + stride, y + 0.3 * s);
    ctx.moveTo(sx + 3.5 * s, y - 3.5 * s);
    ctx.lineTo(sx + 4.2 * s - stride, y + 0.3 * s);
    ctx.stroke();

    // Sleek shadow wolf body + silver chest ruff
    ctx.fillStyle = '#48505f';
    ctx.beginPath();
    ctx.ellipse(sx, y - 4.6 * s, 6.8 * s, 3.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c5ccd6';
    ctx.beginPath();
    ctx.ellipse(sx + 3.6 * s, y - 4.2 * s, 2.5 * s, 2.3 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Wolf head, snout & pointed ears
    ctx.fillStyle = '#48505f';
    ctx.beginPath();
    ctx.arc(sx + 5.6 * s, y - 6.8 * s, 3.1 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(sx + 8.1 * s, y - 6.1 * s, 1.9 * s, 1.2 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sx + 4.0 * s, y - 9.0 * s);
    ctx.lineTo(sx + 5.2 * s, y - 12.2 * s);
    ctx.lineTo(sx + 6.6 * s, y - 9.0 * s);
    ctx.fill();
    // Glowing amber eye
    ctx.fillStyle = '#ffcc4d';
    ctx.beginPath();
    ctx.arc(sx + 6.7 * s, y - 7.1 * s, 0.95 * s, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Sturdy wild boar with bristled spine mane, snout & curved ivory tusks
    ctx.fillStyle = '#4f382c';
    ctx.fillRect(sx - 3.6 * s + stride * 0.5, y - 2.4 * s, 1.4 * s, 2.5 * s);
    ctx.fillRect(sx + 2.4 * s - stride * 0.5, y - 2.4 * s, 1.4 * s, 2.5 * s);

    ctx.fillStyle = '#6c4d3e';
    ctx.beginPath();
    ctx.ellipse(sx, y - 4.2 * s, 6.2 * s, 4.1 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // Dark dorsal ridge bristles
    ctx.fillStyle = '#422d23';
    ctx.beginPath();
    ctx.ellipse(sx - 0.5 * s, y - 7.8 * s, 4.2 * s, 1.2 * s, -0.1, 0, Math.PI * 2);
    ctx.fill();
    // Snout
    ctx.fillStyle = '#b88378';
    ctx.beginPath();
    ctx.ellipse(sx + 6.1 * s, y - 3.6 * s, 1.4 * s, 1.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // Curved tusks
    ctx.fillStyle = '#f8f2e4';
    ctx.beginPath();
    ctx.moveTo(sx + 5.4 * s, y - 2.8 * s);
    ctx.quadraticCurveTo(sx + 7.5 * s, y - 3.2 * s, sx + 7.2 * s, y - 5.2 * s);
    ctx.lineTo(sx + 5.8 * s, y - 4.1 * s);
    ctx.fill();
    // Fierce little eye
    ctx.fillStyle = '#241b17';
    ctx.beginPath();
    ctx.arc(sx + 4.3 * s, y - 5.4 * s, 0.7 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawMerchantShip(
  ctx: CanvasRenderingContext2D,
  _ship: MerchantShip,
  sx: number,
  sy: number,
  scale: number,
  elapsed: number,
): void {
  const s = scale;
  const bob = Math.sin(elapsed * 2.5) * 1.5 * s;
  const y = sy + bob;

  ctx.fillStyle = '#7d4d2c';
  ctx.beginPath();
  ctx.moveTo(sx - 14 * s, y);
  ctx.quadraticCurveTo(sx, y + 7 * s, sx + 14 * s, y);
  ctx.lineTo(sx + 10 * s, y - 5 * s);
  ctx.lineTo(sx - 10 * s, y - 5 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d9a45b';
  ctx.lineWidth = 1.0 * s;
  ctx.beginPath();
  ctx.moveTo(sx - 11 * s, y - 2 * s);
  ctx.lineTo(sx + 11 * s, y - 2 * s);
  ctx.stroke();

  ctx.strokeStyle = '#5a3820';
  ctx.lineWidth = 1.8 * s;
  ctx.beginPath();
  ctx.moveTo(sx, y - 4 * s);
  ctx.lineTo(sx, y - 26 * s);
  ctx.stroke();

  ctx.fillStyle = '#fcf4e3';
  ctx.beginPath();
  ctx.moveTo(sx, y - 24 * s);
  ctx.quadraticCurveTo(sx + 12 * s, y - 16 * s, sx + 2 * s, y - 7 * s);
  ctx.lineTo(sx, y - 7 * s);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#df5b4f';
  ctx.beginPath();
  ctx.moveTo(sx, y - 26 * s);
  ctx.lineTo(sx - 7 * s, y - 24 * s);
  ctx.lineTo(sx, y - 22 * s);
  ctx.closePath();
  ctx.fill();
}

export function drawSkyCraft(
  ctx: CanvasRenderingContext2D,
  craft: SkyCraft,
  sx: number,
  sy: number,
  scale: number,
  elapsed: number,
): void {
  const s = scale;
  const bob = Math.sin(elapsed * 2 + craft.angle) * 2.5 * s;
  const y = sy + bob;

  if (craft.kind === 'balloon') {
    ctx.strokeStyle = 'rgba(220, 200, 165, 0.72)';
    ctx.lineWidth = 0.9 * s;
    ctx.beginPath();
    ctx.moveTo(sx - 3 * s, y + 6 * s);
    ctx.lineTo(sx - 2 * s, y + 12 * s);
    ctx.moveTo(sx + 3 * s, y + 6 * s);
    ctx.lineTo(sx + 2 * s, y + 12 * s);
    ctx.stroke();

    ctx.fillStyle = '#8b5e3c';
    ctx.fillRect(sx - 3 * s, y + 12 * s, 6 * s, 4 * s);

    ctx.fillStyle = craft.color;
    ctx.beginPath();
    ctx.arc(sx, y, 10.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = craft.accent;
    ctx.beginPath();
    ctx.ellipse(sx, y, 4.5 * s, 10.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = craft.accent;
    ctx.beginPath();
    ctx.ellipse(sx, y, 18 * s, 8.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = craft.color;
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(sx - 18 * s, y);
    ctx.lineTo(sx + 18 * s, y);
    ctx.stroke();
    ctx.fillStyle = '#7c5334';
    ctx.beginPath();
    ctx.roundRect(sx - 7 * s, y + 9.5 * s, 14 * s, 5 * s, 2 * s);
    ctx.fill();
    ctx.fillStyle = '#ffe280';
    ctx.fillRect(sx - 4 * s, y + 11 * s, 2.5 * s, 2 * s);
    ctx.fillRect(sx + 1.5 * s, y + 11 * s, 2.5 * s, 2 * s);
  }
}

export function drawWildlife(
  ctx: CanvasRenderingContext2D,
  w: Wildlife,
  sx: number,
  sy: number,
  scale: number,
  nightFactor: number,
  orientalBoat = false,
): void {
  const s = scale;
  if (w.kind === 'bird') {
    if (nightFactor > 0.7) return;
    const flap = Math.sin(w.phase * 4.5) * 4.0 * s;
    ctx.fillStyle = w.color;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 2.6 * s, 1.3 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = w.color;
    ctx.lineWidth = 1.7 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx - 6 * s, sy + flap);
    ctx.quadraticCurveTo(sx - 2.5 * s, sy - 2.4 * s, sx, sy);
    ctx.quadraticCurveTo(sx + 2.5 * s, sy - 2.4 * s, sx + 6 * s, sy + flap);
    ctx.stroke();
  } else if (w.kind === 'butterfly') {
    if (nightFactor > 0.5) return;
    const wing = (0.45 + Math.abs(Math.sin(w.phase * 6)) * 0.8) * 3.0 * s;
    ctx.fillStyle = w.color;
    ctx.beginPath();
    ctx.ellipse(sx - wing * 0.65, sy - 0.5 * s, wing, 1.8 * s, -0.35, 0, Math.PI * 2);
    ctx.ellipse(sx + wing * 0.65, sy - 0.5 * s, wing, 1.8 * s, 0.35, 0, Math.PI * 2);
    ctx.ellipse(sx - wing * 0.45, sy + 1.1 * s, wing * 0.65, 1.2 * s, 0.3, 0, Math.PI * 2);
    ctx.ellipse(sx + wing * 0.45, sy + 1.1 * s, wing * 0.65, 1.2 * s, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (w.kind === 'firefly') {
    if (nightFactor < 0.22) return;
    const pulse = (0.35 + 0.65 * Math.abs(Math.sin(w.phase * 1.4))) * nightFactor;
    const r = 7 * s;
    const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
    grad.addColorStop(0, `rgba(235, 255, 145, ${(pulse * 0.95).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(235, 255, 145, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  } else if (w.kind === 'sheep') {
    // Detailed fluffy wool cloud sheep with tiny black hooves & droopy ears!
    ctx.fillStyle = 'rgba(20, 28, 34, 0.22)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 1.1 * s, 5.2 * s, 2.4 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38322e';
    ctx.fillRect(sx - 2.6 * s, sy - 1.6 * s, 1.0 * s, 2.2 * s);
    ctx.fillRect(sx + 1.4 * s, sy - 1.6 * s, 1.0 * s, 2.2 * s);
    ctx.fillStyle = '#fcf8ef';
    ctx.beginPath();
    ctx.arc(sx - 2.0 * s, sy - 3.3 * s, 2.8 * s, 0, Math.PI * 2);
    ctx.arc(sx + 1.6 * s, sy - 3.4 * s, 2.7 * s, 0, Math.PI * 2);
    ctx.arc(sx - 0.2 * s, sy - 4.9 * s, 2.9 * s, 0, Math.PI * 2);
    ctx.arc(sx + 2.4 * s, sy - 4.4 * s, 2.1 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3b3430';
    ctx.beginPath();
    ctx.ellipse(sx + 4.0 * s, sy - 3.8 * s, 1.8 * s, 1.5 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(sx + 3.0 * s, sy - 4.8 * s, 0.8 * s, 1.4 * s, -0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (w.kind === 'boat') {
    const bob = Math.sin(w.phase * 2) * 1.2 * s;
    const y = sy + bob;
    if (orientalBoat) {
      ctx.fillStyle = '#80412c';
      ctx.beginPath();
      ctx.moveTo(sx - 11 * s, y);
      ctx.quadraticCurveTo(sx, y + 5 * s, sx + 11 * s, y);
      ctx.lineTo(sx + 8 * s, y - 3.5 * s);
      ctx.lineTo(sx - 8 * s, y - 3.5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f5ebd8';
      ctx.fillRect(sx - 5.5 * s, y - 8.5 * s, 11 * s, 5 * s);
      ctx.fillStyle = '#ffda78';
      ctx.fillRect(sx - 3.5 * s, y - 7.5 * s, 7 * s, 3 * s);
      ctx.fillStyle = '#3b4b5c';
      ctx.beginPath();
      ctx.moveTo(sx - 8.5 * s, y - 8.5 * s);
      ctx.quadraticCurveTo(sx, y - 13 * s, sx + 8.5 * s, y - 8.5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#eb4e42';
      ctx.beginPath();
      ctx.arc(sx + 9 * s, y - 4.5 * s, 1.7 * s, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#99643c';
      ctx.beginPath();
      ctx.moveTo(sx - 7 * s, y);
      ctx.quadraticCurveTo(sx, y + 4 * s, sx + 7 * s, y);
      ctx.lineTo(sx + 5 * s, y - 2.5 * s);
      ctx.lineTo(sx - 5 * s, y - 2.5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fcf6e8';
      ctx.beginPath();
      ctx.moveTo(sx, y - 2.5 * s);
      ctx.lineTo(sx, y - 13 * s);
      ctx.lineTo(sx + 6 * s, y - 4 * s);
      ctx.closePath();
      ctx.fill();
    }
  }
}
