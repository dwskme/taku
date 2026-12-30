import { mount } from "svelte";
import App from "./App.svelte";
import "./styles/app.css";

const target = document.getElementById("root");
if (target) {
  mount(App, { target });
}
