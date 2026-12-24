import { diagramResult, LOOK_FONT, prepareDiagram } from "../../diagram/index.ts";
import { diagramComponent } from "./define.ts";

export default diagramComponent({ prepare: prepareDiagram, result: diagramResult, font: LOOK_FONT });
