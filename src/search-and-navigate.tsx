import { defaultServices } from "./services";
import { SearchView } from "./views/search-view";

export default function Command() {
  return <SearchView services={defaultServices} />;
}
