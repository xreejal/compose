// The compose app icon.
import appIconUrl from "../../../../assets/prod/compose-quill.png";

export function ComposeAppIcon(props: { readonly className?: string }) {
  return <img src={appIconUrl} alt="" className={props.className} />;
}
