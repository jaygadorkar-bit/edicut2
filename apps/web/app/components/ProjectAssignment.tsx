import { useId, useRef, useState } from "react";
import { Search, ShieldCheck, UserPlus, Users, X } from "lucide-react";
import type {
  ReviewEditorOption,
  ReviewTeamMember,
} from "../lib/project-review";
import type { ReviewSubmit } from "./ReviewFeedback";

type AssignRoleMode = "editor" | "manager";

function RoleAssignmentDialog({
  mode,
  title,
  assigned,
  options,
  revision,
  ready,
  onSubmit,
}: {
  mode: AssignRoleMode;
  title: string;
  assigned: ReviewTeamMember[];
  options: ReviewEditorOption[];
  revision: number;
  ready: boolean;
  onSubmit: ReviewSubmit;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<HTMLButtonElement>(null),
    search = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const [query, setQuery] = useState(""),
    [selected, setSelected] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");

  const isManager = mode === "manager";
  const filtered = options.filter((person) =>
    person.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  function close() {
    if (busy) return;
    dialog.current?.close();
    opener.current?.focus();
  }

  return (
    <div className="project-assignment__slot">
      <span className="project-assignment__avatar" aria-hidden="true">
        {assigned[0]?.name.slice(0, 1) ||
          (isManager ? <ShieldCheck size={18} /> : <Users size={19} />)}
      </span>
      <div className="project-assignment__summary">
        <span>
          {isManager
            ? assigned.length
              ? "Project manager"
              : "Manager needed"
            : assigned.length
              ? "Assigned editor"
              : "Editor needed"}
        </span>
        <strong>
          {assigned.map((member) => member.name).join(", ") ||
            (isManager
              ? "Assign a manager"
              : "Assign an editor to get started")}
        </strong>
      </div>
      <button
        ref={opener}
        type="button"
        className="review-button"
        disabled={!ready}
        onClick={() => {
          setSelected(assigned[0]?.id || "");
          setQuery("");
          setError("");
          setSuccess("");
          dialog.current?.showModal();
          search.current?.focus();
        }}
      >
        <UserPlus size={16} />
        {isManager
          ? assigned.length
            ? "Change manager"
            : "Assign manager"
          : assigned.length
            ? "Change editor"
            : "Assign editor"}
      </button>
      {success ? (
        <p className="project-assignment__message" role="status">
          {success}
        </p>
      ) : null}
      <dialog
        ref={dialog}
        className="project-assignment-dialog"
        aria-labelledby={headingId}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if ((!isManager && !selected) || busy) return;
            setBusy(true);
            setError("");
            const form = new FormData();
            form.set("intent", isManager ? "set-manager" : "set-editor");
            form.set("userId", selected);
            form.set("expectedRevision", String(revision));
            try {
              const result = await onSubmit(form);
              if (result.error) setError(result.error);
              else {
                setSuccess(
                  result.success ||
                    (isManager ? "Manager assigned." : "Editor assigned."),
                );
                dialog.current?.close();
                opener.current?.focus();
              }
            } catch {
              setError(
                "The assignment could not be confirmed. Refresh the project and try again.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <header>
            <div>
              <p>Project team</p>
              <h2 id={headingId}>
                {isManager
                  ? assigned.length
                    ? "Change the project manager"
                    : "Assign a project manager"
                  : assigned.length
                    ? "Change the editor"
                    : "Find the right editor"}
              </h2>
              <span>{title}</span>
            </div>
            <button
              type="button"
              className="review-icon-button"
              aria-label={`Close ${mode} assignment`}
              disabled={busy}
              onClick={close}
            >
              <X size={19} />
            </button>
          </header>
          <label className="project-assignment-dialog__search">
            <Search size={17} />
            <span className="sr-only">
              {isManager ? "Search active managers" : "Search active editors"}
            </span>
            <input
              ref={search}
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={isManager ? "Search managers…" : "Search editors…"}
              disabled={busy}
            />
          </label>
          <fieldset
            className="project-assignment-dialog__options"
            disabled={busy}
          >
            <legend className="sr-only">
              {isManager ? "Choose a project manager" : "Choose an editor"}
            </legend>
            {isManager && assigned.length ? (
              <label className={selected === "" ? "is-selected" : ""}>
                <input
                  type="radio"
                  name="assigned-manager"
                  value=""
                  checked={selected === ""}
                  onChange={() => setSelected("")}
                />
                <span className="project-assignment__avatar" aria-hidden="true">
                  –
                </span>
                <span>
                  <strong>No manager assigned</strong>
                  <small>Remove manager access for this client</small>
                </span>
              </label>
            ) : null}
            {filtered.length ? (
              filtered.map((person) => (
                <label
                  key={person.id}
                  className={selected === person.id ? "is-selected" : ""}
                >
                  <input
                    type="radio"
                    name={`assigned-${mode}`}
                    value={person.id}
                    checked={selected === person.id}
                    onChange={() => setSelected(person.id)}
                    required={!isManager}
                  />
                  <span
                    className="project-assignment__avatar"
                    aria-hidden="true"
                  >
                    {person.name.slice(0, 1)}
                  </span>
                  <span>
                    <strong>{person.name}</strong>
                    <small>
                      {person.activeProjects
                        ? `${person.activeProjects} active project${person.activeProjects === 1 ? "" : "s"}`
                        : isManager
                          ? "Available to manage"
                          : "Available for a new project"}
                    </small>
                  </span>
                  {assigned.some((member) => member.id === person.id) ? (
                    <em>Current</em>
                  ) : null}
                </label>
              ))
            ) : (
              <p role="status">
                {options.length
                  ? `No ${isManager ? "managers" : "editors"} match your search.`
                  : isManager
                    ? "No active project managers yet. Ask an administrator to add a project manager in Role manager."
                    : "No active editors yet. Ask an administrator to add an editor account in Role manager."}
              </p>
            )}
          </fieldset>
          <p className="project-assignment-dialog__hint">
            {isManager
              ? "The assigned project manager can coordinate this client's projects, brief files, and chat."
              : assigned.length
                ? "The previous editor will lose access to this project. Existing versions and feedback stay saved."
                : "The assigned editor will see this project in their workspace and can upload review cuts."}
          </p>
          {error ? (
            <p className="review-error" role="alert">
              {error}
            </p>
          ) : null}
          <footer>
            <button
              type="button"
              className="review-button"
              disabled={busy}
              onClick={close}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="review-button review-button--primary"
              disabled={
                busy ||
                (!isManager && !selected) ||
                (!isManager && assigned.length === 1 && assigned[0].id === selected) ||
                (isManager && (assigned[0]?.id ?? "") === selected)
              }
            >
              {busy
                ? "Saving…"
                : isManager
                  ? selected
                    ? "Assign manager"
                    : "Remove manager"
                  : "Assign editor"}
            </button>
          </footer>
        </form>
      </dialog>
    </div>
  );
}

export function ProjectAssignment({
  title,
  members,
  editors,
  managers = [],
  revision,
  canAssign,
  canAssignManager = false,
  ready,
  onSubmit,
  compact = false,
}: {
  title: string;
  members: ReviewTeamMember[];
  editors: ReviewEditorOption[];
  managers?: ReviewEditorOption[];
  revision: number;
  canAssign: boolean;
  canAssignManager?: boolean;
  ready: boolean;
  onSubmit: ReviewSubmit;
  compact?: boolean;
}) {
  const assignedEditors = members.filter(
    (member) => !member.role || member.role === "editor",
  );
  const assignedManagers = members.filter(
    (member) => member.role === "project_manager",
  );

  if (!canAssign && !canAssignManager) {
    return (
      <section
        className={`project-assignment ${assignedEditors.length ? "" : "project-assignment--empty"} ${compact ? "project-assignment--compact" : ""}`}
        aria-label={`Team assignment for ${title}`}
      >
        <div className="project-assignment__slot">
          <span className="project-assignment__avatar" aria-hidden="true">
            {assignedEditors[0]?.name.slice(0, 1) || <Users size={19} />}
          </span>
          <div className="project-assignment__summary">
            <span>
              {assignedEditors.length
                ? "Assigned editor"
                : "Editor assignment in progress"}
            </span>
            <strong>
              {assignedEditors.map((member) => member.name).join(", ") ||
                "We’re matching this project with an editor"}
            </strong>
          </div>
        </div>
        {assignedManagers.length ? (
          <div className="project-assignment__slot">
            <span className="project-assignment__avatar" aria-hidden="true">
              {assignedManagers[0]?.name.slice(0, 1) || <ShieldCheck size={18} />}
            </span>
            <div className="project-assignment__summary">
              <span>Project manager</span>
              <strong>
                {assignedManagers.map((member) => member.name).join(", ")}
              </strong>
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section
      className={`project-assignment ${assignedEditors.length ? "" : "project-assignment--empty"} ${compact ? "project-assignment--compact" : ""}`}
      aria-label={`Editor and manager assignment for ${title}`}
    >
      {canAssign ? (
        <RoleAssignmentDialog
          mode="editor"
          title={title}
          assigned={assignedEditors}
          options={editors}
          revision={revision}
          ready={ready}
          onSubmit={onSubmit}
        />
      ) : null}
      {canAssignManager ? (
        <RoleAssignmentDialog
          mode="manager"
          title={title}
          assigned={assignedManagers}
          options={managers}
          revision={revision}
          ready={ready}
          onSubmit={onSubmit}
        />
      ) : null}
    </section>
  );
}
