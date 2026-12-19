import { JSXElement } from "solid-js";

import { forkInfo } from "../../constants/fork";
import { tr } from "../../i18n";
import { AnimatedModal } from "../common/AnimatedModal";
import { Button } from "../common/Button";

export function ContactModal(): JSXElement {
  const buttonClass = " gap-4 text-md p-4 text-lg justify-start";

  return (
    <AnimatedModal
      id="Contact"
      modalClass="max-w-4xl"
      title={tr("联系我们", "Contact")}
    >
      <div>
        {tr(
          "有问题、建议或发现了 bug？欢迎在 GitHub 上提交 Issue，我们会尽快回复。账号、会员与退款等涉及个人信息的问题，请发邮件至 support@dazi.win。",
          "Have a question, an idea or found a bug? Open an issue on GitHub and we'll get back to you soon. For anything involving personal information, like your account, membership or refunds, email support@dazi.win.",
        )}
      </div>
      <div class="mt-4 grid gap-4 md:grid-cols-3">
        <Button
          variant="button"
          href={`${forkInfo.issuesUrl}/new?labels=bug`}
          text={tr("问题反馈", "Bug report")}
          class={buttonClass}
          fa={{
            icon: "fa-bug",
            fixedWidth: true,
          }}
        />
        <Button
          variant="button"
          href={`${forkInfo.issuesUrl}/new?labels=enhancement`}
          text={tr("功能建议", "Feature request")}
          class={buttonClass}
          fa={{
            icon: "fa-lightbulb",
            fixedWidth: true,
          }}
        />
        <Button
          variant="button"
          href="mailto:support@dazi.win"
          text={tr("邮件联系", "Email")}
          class={buttonClass}
          fa={{
            icon: "fa-envelope",
            fixedWidth: true,
          }}
        />
      </div>
    </AnimatedModal>
  );
}
