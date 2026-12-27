export const gameState = {
  currentScene: 'DespachoScene',
  currentVerb: 'Mirar',
  hoveredTarget: '',
  selectedItem: null,
  inventory: [],
  flags: {
    llaveAgarrada: false,
    puertaAbierta: false
  }
};

export function resetVerb() {
  gameState.currentVerb = 'Mirar';
  gameState.selectedItem = null;
  document.querySelectorAll('.verb-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.verb === 'Mirar');
  });
}

export function initUI(getActiveScene) {
  const verbButtons = document.querySelectorAll('.verb-btn');

  verbButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      verbButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      gameState.currentVerb = btn.dataset.verb;
      gameState.selectedItem = null;
      updateActionBar();
    });
  });

  updateActionBar();
  renderInventory(getActiveScene);
}

export function updateActionBar() {
  const bar = document.getElementById('action-bar');
  if (!bar) return;

  if (gameState.selectedItem) {
    bar.textContent = `Usar ${gameState.selectedItem.name} con ${gameState.hoveredTarget || '...'}`;
  } else {
    bar.textContent = `${gameState.currentVerb} ${gameState.hoveredTarget}`.trim();
  }
}

export function renderInventory(getActiveScene) {
  const slots = document.querySelectorAll('.inv-slot');

  slots.forEach((slot, idx) => {
    slot.innerHTML = '';
    const item = gameState.inventory[idx];

    if (item) {
      const img = document.createElement('img');
      img.src = item.icon;
      img.alt = item.name;
      img.title = item.name;
      slot.appendChild(img);

      slot.onmouseenter = () => {
        gameState.hoveredTarget = item.name;
        updateActionBar();
      };

      slot.onmouseleave = () => {
        gameState.hoveredTarget = '';
        updateActionBar();
      };

      slot.onclick = () => {
        const scene = getActiveScene();
        if (gameState.currentVerb === 'Mirar') {
          if (scene) scene.say(item.description);
        } else {
          gameState.selectedItem = item;
          updateActionBar();
        }
      };
    } else {
      slot.onmouseenter = null;
      slot.onmouseleave = null;
      slot.onclick = null;
    }
  });
}
