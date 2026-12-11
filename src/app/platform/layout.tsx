import { requireOperator } from "./require-operator";

// Every page under /platform is for platform admins only. Pages check again:
// a layout doesn't re-run on client navigation.
export default async function OperatorLayout({
  children,
}: LayoutProps<"/platform">) {
  await requireOperator("/platform");
  return children;
}
