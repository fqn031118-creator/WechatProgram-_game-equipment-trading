const screens = [...document.querySelectorAll(".screen")];
const navButtons = [...document.querySelectorAll("[data-route-target]")];
const toast = document.getElementById("toast");

const state = {
  route: "home"
};

function setActiveRoute(route) {
  state.route = route;

  screens.forEach((screen) => {
    screen.classList.toggle("active", screen.dataset.route === route);
  });

  document.querySelectorAll(".tabbar").forEach((tabbar) => {
    tabbar.querySelectorAll("[data-route-target]").forEach((button) => {
      button.classList.toggle("active", button.dataset.routeTarget === route);
    });
  });
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");

  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    toast.classList.remove("visible");
  }, 1800);
}

navButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const route = button.dataset.routeTarget;
    if (!route) return;
    setActiveRoute(route);
  });
});

document.querySelectorAll("[data-action='paid']").forEach((button) => {
  button.addEventListener("click", () => {
    showToast("支付已确认，订单进入鉴定托管流程");
    setActiveRoute("profile");
  });
});

document.querySelectorAll(".trade-item.featured").forEach((item) => {
  item.addEventListener("click", () => {
    setActiveRoute("edit");
  });
});

document.querySelectorAll(".pay-option").forEach((label) => {
  label.addEventListener("click", () => {
    document.querySelectorAll(".pay-option").forEach((node) => {
      node.classList.remove("selected");
    });
    label.classList.add("selected");
    const input = label.querySelector("input");
    if (input) input.checked = true;
  });
});

document.querySelectorAll(".tag, .chip, .filter-chip").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.classList.contains("add")) {
      showToast("这里可以继续扩展标签选择器");
      return;
    }

    const parent = button.parentElement;
    if (button.classList.contains("chip") || button.classList.contains("filter-chip")) {
      parent.querySelectorAll(`.${button.classList.contains("chip") ? "chip" : "filter-chip"}`).forEach((peer) => {
        peer.classList.remove("active");
      });
    }

    button.classList.toggle("active");
  });
});

document.querySelectorAll(".trade-tab").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".trade-tab").forEach((peer) => peer.classList.remove("active"));
    button.classList.add("active");
    showToast(`已切换到“${button.textContent.trim()}”视图`);
  });
});

setActiveRoute(state.route);
