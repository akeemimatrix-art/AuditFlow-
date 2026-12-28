(() => {
  const client = window.auditFlowSupabase || null;
  const $ = id => document.getElementById(id);
  if (!client || !$("template-image-gallery")) return;

  let templates = [];
  let selectedTemplate = null;
  let currentUser = null;
  const promptMessage = (text, type = "info") => {
    const node = $("prompt-message");
    node.textContent = text || "";
    node.className = text ? "notice notice-" + type : "notice";
  };
  const uploadMessage = (text, type = "info") => {
    const node = $("template-upload-message");
    node.textContent = text || "";
    node.className = text ? "notice notice-" + type : "notice";
  };
  const addText = (parent, tag, value, className) => {
    const node = document.createElement(tag);
    node.textContent = String(value ?? "");
    if (className) node.className = className;
    parent.append(node);
    return node;
  };
  const selectTemplate = id => {
    selectedTemplate = templates.find(item => item.id === id) || null;
    $("prompt-template").value = selectedTemplate?.id || "";
    document.querySelectorAll(".template-image-card").forEach(card => {
      card.classList.toggle("is-selected", card.dataset.templateId === id);
    });
    promptMessage(selectedTemplate ? "Selected template: " + selectedTemplate.name : "Template selection cleared.");
  };
  const renderTemplates = () => {
    const gallery = $("template-image-gallery");
    const select = $("prompt-template");
    gallery.replaceChildren();
    select.replaceChildren(new Option("No template selected", ""));
    if (!templates.length) {
      addText(gallery, "p", "No custom template images have been uploaded yet. The Prompt Studio is ready to use without a template.", "key-note");
      return;
    }
    const grid = addText(gallery, "div", "", "template-image-grid");
    templates.forEach(item => {
      const card = document.createElement("article");
      card.className = "template-image-card";
      card.dataset.templateId = item.id;
      const url = client.storage.from("templates").getPublicUrl(item.image_path).data.publicUrl;
      const image = document.createElement("img");
      image.src = url;
      image.alt = item.name + " reference";
      image.loading = "lazy";
      const body = document.createElement("div");
      body.className = "template-image-card-body";
      addText(body, "span", item.category || "General", "template-category");
      addText(body, "h3", item.name);
      addText(body, "p", item.description || "Visual reference template.");
      const actions = document.createElement("div");
      actions.className = "template-image-actions";
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "btn btn-secondary";
      choose.textContent = "Use this template";
      choose.addEventListener("click", () => selectTemplate(item.id));
      actions.append(choose);
      if (currentUser?.app_metadata?.role === "admin") {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "btn btn-ghost";
        remove.textContent = "Delete";
        remove.addEventListener("click", async () => {
          if (!confirm("Delete this shared template and its image?")) return;
          remove.disabled = true;
          const { error: rowError } = await client.from("design_templates").delete().eq("id", item.id);
          if (rowError) {
            remove.disabled = false;
            uploadMessage("Could not delete the template: " + rowError.message, "error");
            return;
          }
          const { error: imageError } = await client.storage.from("templates").remove([item.image_path]);
          if (imageError) uploadMessage("The template was deleted, but its image cleanup needs review.", "info");
          if (selectedTemplate?.id === item.id) selectTemplate("");
          await loadTemplates();
        });
        actions.append(remove);
      }
      body.append(actions);
      card.append(image, body);
      card.addEventListener("click", event => {
        if (event.target.closest("button")) return;
        selectTemplate(item.id);
      });
      grid.append(card);
      select.add(new Option(item.name + " · " + (item.category || "General"), item.id));
    });
    if (selectedTemplate) selectTemplate(selectedTemplate.id);
  };

  const loadTemplates = async () => {
    const { data, error } = await client.from("design_templates")
      .select("id,name,description,category,image_path,prompt_instructions")
      .eq("is_published", true).order("created_at", { ascending: false });
    if (error) {
      $("template-image-gallery").textContent = "Could not load templates. Refresh the page to retry.";
      console.error("Template gallery load failed:", error.message);
      return;
    }
    templates = data || [];
    if (selectedTemplate && !templates.some(item => item.id === selectedTemplate.id)) selectedTemplate = null;
    renderTemplates();
  };

  const assistantInstructions = {
    claude: "Work as a careful senior engineer. First inspect the existing project and explain the relevant architecture and risks. Propose a concise implementation plan, then implement the requested changes. Preserve working behaviour, avoid unrelated rewrites, and run appropriate tests or checks. Report files changed, decisions made, test results and any remaining limitations.",
    cursor: "Act as the coding agent working inside this repository. Inspect the relevant files before editing, follow existing patterns and conventions, and make the requested changes directly. Keep the diff focused, avoid replacing working systems unnecessarily, run relevant tests and lint/type checks, and summarize the changes with exact file paths.",
    copilot: "Act as an experienced pair programmer. Use the surrounding code and repository conventions as the source of truth. Implement the requested behaviour with clear, maintainable code, handle errors and edge cases, and add or update tests where practical. Do not invent APIs or remove existing functionality. Explain the final changes and verification.",
    chatgpt: "Act as a senior software engineer and implementation partner. Review the project context before proposing code. Break the work into practical steps, identify assumptions, implement complete solutions rather than placeholders, and preserve existing functionality. Include error handling, security considerations and tests. Finish with a concise change summary and honest verification results."
  };

  const generate = () => {
    const assistant = $("prompt-assistant").value;
    const project = $("prompt-project").value.trim() || "My project";
    const type = $("prompt-type").value.trim() || "A software project";
    const stack = $("prompt-stack").value.trim() || "Inspect the repository to identify the stack.";
    const current = $("prompt-current").value.trim() || "Inspect the current codebase and describe the current implementation before changing it.";
    const goal = $("prompt-goal").value.trim();
    const requirements = $("prompt-requirements").value.trim() || "Use sensible defaults and follow existing project conventions.";
    const constraints = $("prompt-constraints").value.trim() || "Preserve existing working features, authentication, data and visual identity. Avoid unrelated refactors.";
    const template = selectedTemplate;
    const templateImageUrl = template
      ? client.storage.from("templates").getPublicUrl(template.image_path).data.publicUrl
      : "";
    const prompt = [
      "You are working on: " + project,
      "PROJECT TYPE\n" + type,
      "TECHNOLOGY STACK\n" + stack,
      "CURRENT STATE / PROBLEM\n" + current,
      "OBJECTIVE\n" + (goal || "Review the project and propose the highest-value next implementation step. Ask only if a required detail cannot be inferred safely."),
      "REQUIREMENTS AND ACCEPTANCE CRITERIA\n" + requirements,
      "CONSTRAINTS\n" + constraints,
      template ? "VISUAL TEMPLATE REFERENCE\nName: " + template.name + "\nCategory: " + template.category + "\nDescription: " + (template.description || "See the uploaded reference image.") + "\nReference image URL: " + templateImageUrl + "\nAttach this image to your assistant conversation so it can inspect the visual details.\nImplementation instructions:\n" + (template.prompt_instructions || "Study the reference image and reproduce its layout, hierarchy, spacing, responsive behaviour and visual style without copying unrelated content.") : "",
      "WORKING RULES\n" + assistantInstructions[assistant],
      "Before finishing, verify the result with the available tests or checks. Do not claim checks passed unless you actually ran them. List the changed files, key decisions, test results and known follow-up work."
    ].filter(Boolean).join("\n\n");
    $("prompt-output").value = prompt;
    $("copy-prompt").disabled = false;
    promptMessage("Generated a prompt for " + $("prompt-assistant").selectedOptions[0].text + ".", "success");
  };

  $("generate-prompt").addEventListener("click", generate);
  $("prompt-template").addEventListener("change", () => selectTemplate($("prompt-template").value));
  $("copy-prompt").addEventListener("click", async () => {
    const value = $("prompt-output").value;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      promptMessage("Prompt copied to clipboard.", "success");
    } catch (_) {
      $("prompt-output").focus();
      $("prompt-output").select();
      promptMessage("Select and copy the generated prompt.", "info");
    }
  });

  const initializeAdmin = async () => {
    try {
      const { data: sessionData } = await client.auth.getSession();
      if (sessionData?.session) await client.auth.refreshSession();
      const { data } = await client.auth.getUser();
      currentUser = data?.user || null;
      if (currentUser?.app_metadata?.role === "admin") $("admin-template-manager").hidden = false;
    } catch (error) {
      console.warn("Could not load template administrator status:", error);
    }
    await loadTemplates();
  };

  $("admin-template-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (currentUser?.app_metadata?.role !== "admin") {
      uploadMessage("Your account does not have template administrator permissions.", "error");
      return;
    }
    const file = $("template-upload-image").files?.[0];
    const name = $("template-upload-name").value.trim();
    const category = $("template-upload-category").value.trim();
    if (!file || !name || !category) return uploadMessage("Add a name, category and reference image.", "error");
    if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
      return uploadMessage("Choose a PNG, JPG or WebP image no larger than 8 MB.", "error");
    }
    const button = $("template-upload-submit");
    button.disabled = true;
    uploadMessage("Uploading image and saving template…");
    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = "library/" + crypto.randomUUID() + "." + extension;
    try {
      const { error: uploadError } = await client.storage.from("templates").upload(path, file, {
        contentType: file.type, cacheControl: "3600", upsert: false
      });
      if (uploadError) throw uploadError;
      const { error: insertError } = await client.from("design_templates").insert({
        name,
        category,
        description: $("template-upload-description").value.trim(),
        prompt_instructions: $("template-upload-instructions").value.trim(),
        image_path: path,
        is_published: true,
        created_by: currentUser.id
      });
      if (insertError) {
        await client.storage.from("templates").remove([path]);
        throw insertError;
      }
      $("admin-template-form").reset();
      $("template-upload-category").value = "Dashboard";
      uploadMessage("Template published to the shared gallery.", "success");
      await loadTemplates();
    } catch (error) {
      console.error("Template upload failed:", error);
      uploadMessage(error.message || "Could not upload the template.", "error");
    } finally {
      button.disabled = false;
    }
  });

  initializeAdmin();
})();