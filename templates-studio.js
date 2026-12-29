(() => {
  const client = window.auditFlowSupabase || null;
  const $ = id => document.getElementById(id);
  if (!client || !$("template-image-gallery")) return;

  let templates = [];
  let templateImageUrls = new Map();
  let selectedTemplate = null;
  let currentUser = null;
  let activeStep = 1;
  let highestUnlockedStep = 1;
  let startingFromScratch = false;
  let styleChosen = false;

  const steps = [1, 2, 3, 4];
  const stepNames = {
    1: "Start with your project.",
    2: "Choose a design.",
    3: "Describe what you want to build.",
    4: "Your prompt is ready."
  };

  const promptMessage = (text, type = "info") => {
    const node = $("prompt-message");
    if (!node) return;
    node.textContent = text || "";
    node.className = text ? "notice notice-" + type : "notice";
  };
  const uploadMessage = (text, type = "info") => {
    const node = $("template-upload-message");
    if (!node) return;
    node.textContent = text || "";
    node.className = text ? "notice notice-" + type : "notice";
  };
  const stepMessage = (id, text) => {
    const node = $(id);
    if (node) node.textContent = text || "";
  };
  const addText = (parent, tag, value, className) => {
    const node = document.createElement(tag);
    node.textContent = String(value ?? "");
    if (className) node.className = className;
    parent.append(node);
    return node;
  };

  const showStep = step => {
    if (!steps.includes(step) || step > highestUnlockedStep) return;
    activeStep = step;
    steps.forEach(number => {
      const panel = $("workflow-step-" + number);
      if (panel) panel.hidden = number !== step;
    });
    document.querySelectorAll("[data-workflow-go]").forEach(button => {
      const number = Number(button.dataset.workflowGo);
      const unlocked = number <= highestUnlockedStep;
      button.disabled = !unlocked;
      button.classList.toggle("is-current", number === step);
      button.classList.toggle("is-complete", number < step);
      if (number === step) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
    const status = $("workflow-progress-status");
    if (status) status.textContent = "Step " + step + " of 4 · " + stepNames[step];
    const percent = Math.round((step / steps.length) * 100);
    const percentLabel = $("workflow-progress-percent");
    const progressTrack = $("workflow-progress-track");
    const progressFill = $("workflow-progress-fill");
    if (percentLabel) percentLabel.textContent = percent + "%";
    if (progressTrack) progressTrack.setAttribute("aria-valuenow", String(percent));
    if (progressFill) progressFill.style.width = percent + "%";
    const shell = $("main-content");
    if (shell) shell.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const unlockAndShow = step => {
    highestUnlockedStep = Math.max(highestUnlockedStep, step);
    showStep(step);
  };

  document.querySelectorAll("[data-workflow-go]").forEach(button => {
    button.addEventListener("click", () => showStep(Number(button.dataset.workflowGo)));
  });
  document.querySelectorAll("[data-workflow-back]").forEach(button => {
    button.addEventListener("click", () => showStep(Number(button.dataset.workflowBack)));
  });

  // code-audit.js inserts these cards before this file runs. Move them into
  // their relevant steps, keeping all existing audit/restyle behaviour intact.
  const uploadSlot = $("codebase-slot");
  const designSlot = $("design-step-slot");
  const repairCard = uploadSlot?.querySelector("#template-section");
  const aiToolsCard = uploadSlot?.querySelector("#ai-credit-tools");
  if (repairCard && designSlot) designSlot.append(repairCard);
  if (aiToolsCard && designSlot) designSlot.append(aiToolsCard);
  const reportCard = uploadSlot?.querySelector(".report-picker-card");
  const historySlot = $("workflow-history-slot");
  if (reportCard && historySlot) historySlot.append(reportCard);

  // Keep the upload step simple: selecting a file unlocks Design. Running the
  // scan remains optional, and starting from scratch is also supported.
  const uploadInput = $("code-zip");
  const continueProject = $("workflow-continue-1");
  const uploadZone = $("code-upload-dropzone");
  if (uploadZone && !document.getElementById("template-supported-formats")) {
    const formats = document.createElement("p");
    formats.id = "template-supported-formats";
    formats.className = "template-supported-formats";
    formats.innerHTML = '<strong>Supported files</strong><span>.zip</span><span>.js / .jsx</span><span>.ts / .tsx</span><span>.py</span><span>.php</span><span>.go</span><span>.java</span><span>.html / .css</span><span>.json / .yaml</span>';
    uploadZone.parentElement?.append(formats);
  }
  const refreshProjectStep = () => {
    const file = uploadInput?.files?.[0] || null;
    const hasFile = Boolean(file);
    const canContinue = hasFile || startingFromScratch;
    const auditButton = $("code-submit");
    const uploadZone = $("code-upload-dropzone");
    const startBlank = $("workflow-start-from-scratch");
    if (continueProject) {
      continueProject.disabled = !canContinue;
      continueProject.classList.toggle("btn-primary", startingFromScratch);
      continueProject.classList.toggle("btn-secondary", !startingFromScratch);
    }
    if (auditButton) {
      auditButton.disabled = !hasFile;
      auditButton.textContent = hasFile ? "Audit this codebase" : "Select a file to audit";
      auditButton.classList.toggle("is-ready", hasFile);
    }
    if (uploadZone) uploadZone.classList.toggle("has-file", hasFile);
    if (startBlank) {
      startBlank.classList.toggle("is-selected", startingFromScratch);
      startBlank.textContent = startingFromScratch ? "✓ New project selected" : "Start a new project from scratch";
    }
    const fileName = $("code-upload-filename");
    if (fileName && hasFile) {
      const bytes = file.size < 1024 * 1024 ? (file.size / 1024).toFixed(0) + " KB" : (file.size / 1048576).toFixed(2) + " MB";
      fileName.textContent = "✓ " + file.name + " · " + bytes;
      fileName.classList.add("is-file-ready");
    } else if (fileName) {
      fileName.classList.remove("is-file-ready");
      fileName.textContent = startingFromScratch
        ? "New project selected · No upload needed"
        : "No project selected yet";
    }
    if (hasFile) {
      stepMessage("workflow-step-1-message", "Project ready. Run the code audit or continue straight to Design.");
    } else if (startingFromScratch) {
      stepMessage("workflow-step-1-message", "New project selected. Continue to choose a design.");
    } else {
      stepMessage("workflow-step-1-message", "Choose a project file or start a new project to continue.");
    }
  };
  uploadInput?.addEventListener("change", () => {
    if (uploadInput.files?.[0]) startingFromScratch = false;
    refreshProjectStep();
  });
  $("workflow-start-from-scratch")?.addEventListener("click", () => {
    startingFromScratch = true;
    if (uploadInput) {
      uploadInput.value = "";
      uploadInput.dispatchEvent(new Event("change", { bubbles: true }));
    }
    refreshProjectStep();
  });
  continueProject?.addEventListener("click", () => {
    if (!uploadInput?.files?.[0] && !startingFromScratch) return;
    if (startingFromScratch && $("prompt-project") && !$("prompt-project").value.trim()) {
      $("prompt-project").value = "New project";
    }
    unlockAndShow(2);
  });

  const designStatus = text => stepMessage("workflow-step-2-message", text);
  const designMiniStepNames = {
    1: "Description",
    2: "Colors & typography",
    3: "Layout & screens",
    4: "Visual references"
  };
  let activeDesignMiniStep = 1;
  let highestDesignMiniStep = 1;

  const designDescription = $("design-description");
  const designDescriptionCount = $("design-description-count");

  const canContinueDesignMiniStep = step => {
    if (step === 1) return (designDescription?.value.trim().length || 0) >= 30;
    if (step === 2) return Boolean(
      $("design-colors")?.value.trim() || $("design-typography")?.value.trim()
    );
    if (step === 3) return Boolean(
      $("design-layout")?.value.trim() || $("design-screens")?.value.trim()
    );
    return step === 4;
  };

  const refreshDesignMiniStep = () => {
    const descriptionLength = designDescription?.value.trim().length || 0;
    if (designDescriptionCount) {
      designDescriptionCount.textContent = descriptionLength + " / 30";
    }
    if (designDescription) {
      designDescription.classList.toggle("is-complete", descriptionLength >= 30);
    }

    const rules = {
      1: canContinueDesignMiniStep(1),
      2: canContinueDesignMiniStep(2),
      3: canContinueDesignMiniStep(3)
    };
    Object.entries(rules).forEach(([step, ready]) => {
      const button = $("design-mini-next-" + step);
      if (button) button.disabled = !ready;
      const message = $("design-mini-message-" + step);
      if (!message) return;
      if (Number(step) === 1) {
        message.textContent = ready
          ? "Description complete. Continue to choose colors and typography."
          : "Add at least 30 characters to unlock the next section.";
      } else if (Number(step) === 2) {
        message.textContent = ready
          ? "Design system details saved. Continue to layout and screens."
          : "Add a color palette, typography direction or both to continue.";
      } else {
        message.textContent = ready
          ? "Your structure is defined. Visual references are optional."
          : "Choose a layout approach or list at least one main screen.";
      }
    });

    document.querySelectorAll("[data-design-mini-go]").forEach(button => {
      const step = Number(button.dataset.designMiniGo);
      const prerequisitesComplete = step === 1
        || (step === 2 && canContinueDesignMiniStep(1))
        || (step === 3 && canContinueDesignMiniStep(1) && canContinueDesignMiniStep(2))
        || (step === 4 && canContinueDesignMiniStep(1) && canContinueDesignMiniStep(2) && canContinueDesignMiniStep(3));
      const unlocked = step <= highestDesignMiniStep && prerequisitesComplete;
      button.disabled = !unlocked;
      button.classList.toggle("is-current", step === activeDesignMiniStep);
      button.classList.toggle("is-complete", step < activeDesignMiniStep);
      if (step === activeDesignMiniStep) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
  };

  const showDesignMiniStep = step => {
    const prerequisitesComplete = step === 1
      || (step === 2 && canContinueDesignMiniStep(1))
      || (step === 3 && canContinueDesignMiniStep(1) && canContinueDesignMiniStep(2))
      || (step === 4 && canContinueDesignMiniStep(1) && canContinueDesignMiniStep(2) && canContinueDesignMiniStep(3));
    if (step < 1 || step > 4 || step > highestDesignMiniStep || !prerequisitesComplete) return;
    activeDesignMiniStep = step;
    [1,2,3,4].forEach(number => {
      const panel = $("design-mini-step-" + number);
      if (panel) panel.hidden = number !== step;
      if (panel) panel.classList.toggle("is-current", number === step);
    });
    const status = $("design-mini-status");
    if (status) status.textContent = "Design section " + step + " of 4 · " + designMiniStepNames[step];
    const percent = step * 25;
    const percentLabel = $("design-mini-percent");
    const progress = $("design-mini-progress");
    const fill = $("design-mini-progress-fill");
    if (percentLabel) percentLabel.textContent = percent + "%";
    if (progress) progress.setAttribute("aria-valuenow", String(percent));
    if (fill) fill.style.width = percent + "%";
    refreshDesignMiniStep();
    const panel = $("design-mini-step-" + step);
    panel?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  ["design-description","design-colors","design-typography","design-layout","design-screens"].forEach(id => {
    $(id)?.addEventListener("input", refreshDesignMiniStep);
    $(id)?.addEventListener("change", refreshDesignMiniStep);
  });

  document.querySelectorAll("[data-design-mini-go]").forEach(button => {
    button.addEventListener("click", () => showDesignMiniStep(Number(button.dataset.designMiniGo)));
  });
  $("design-mini-next-1")?.addEventListener("click", () => {
    if (!canContinueDesignMiniStep(1)) return;
    highestDesignMiniStep = Math.max(highestDesignMiniStep, 2);
    showDesignMiniStep(2);
  });
  $("design-mini-next-2")?.addEventListener("click", () => {
    if (!canContinueDesignMiniStep(2)) return;
    highestDesignMiniStep = Math.max(highestDesignMiniStep, 3);
    showDesignMiniStep(3);
  });
  $("design-mini-next-3")?.addEventListener("click", () => {
    if (!canContinueDesignMiniStep(3)) return;
    highestDesignMiniStep = Math.max(highestDesignMiniStep, 4);
    showDesignMiniStep(4);
  });

  document.querySelectorAll("[data-design-mini-back]").forEach(button => {
    button.addEventListener("click", () => showDesignMiniStep(Number(button.dataset.designMiniBack)));
  });

  const selectTemplate = id => {
    selectedTemplate = templates.find(item => item.id === id) || null;
    const promptSelect = $("prompt-template");
    if (promptSelect) promptSelect.value = selectedTemplate?.id || "";
    document.querySelectorAll(".template-image-card").forEach(card => {
      card.classList.toggle("is-selected", card.dataset.templateId === id);
    });
    if (selectedTemplate) {
      designStatus("Selected reference: " + selectedTemplate.name + ". You can continue when ready.");
    } else if (styleChosen) {
      const look = $("look");
      designStatus("Selected built-in style: " + (look?.selectedOptions?.[0]?.textContent || "Default style") + ".");
    } else {
      designStatus("References are optional. Continue when your design direction is ready.");
    }
    refreshDesignMiniStep();
  };

  $("look")?.addEventListener("change", () => {
    const look = $("look");
    styleChosen = Boolean(look?.value);
    if (selectedTemplate) selectTemplate("");
    else {
      designStatus(styleChosen
        ? "Selected built-in style: " + (look?.selectedOptions?.[0]?.textContent || "Default style") + "."
        : "You can skip references or choose a built-in style.");
      refreshDesignMiniStep();
    }
  });
  const lookSelect = $("look");
  if (lookSelect && !lookSelect.querySelector('option[value=""]')) {
    lookSelect.insertBefore(new Option("Choose a style preset (optional)", ""), lookSelect.firstChild);
    lookSelect.value = "";
    lookSelect.dispatchEvent(new Event("change", { bubbles: true }));
  }

  $("workflow-use-design")?.addEventListener("click", () => {
    if (!canContinueDesignMiniStep(1) || !canContinueDesignMiniStep(2) || !canContinueDesignMiniStep(3)) {
      designStatus("Complete the description, colors/typography and layout/screens sections before continuing.");
      return;
    }
    if ($("prompt-project") && !$("prompt-project").value.trim() && startingFromScratch) {
      $("prompt-project").value = "New project";
    }
    unlockAndShow(3);
  });

  const renderTemplates = () => {
    const gallery = $("template-image-gallery");
    const select = $("prompt-template");
    if (!gallery || !select) return;
    gallery.replaceChildren();
    select.replaceChildren(new Option("No template selected", ""));
    if (!templates.length) {
      addText(gallery, "p", "No reference images have been uploaded yet. You can still choose one of the built-in styles above.", "key-note");
      return;
    }
    const grid = addText(gallery, "div", "", "template-image-grid");
    templates.forEach(item => {
      const card = document.createElement("article");
      card.className = "template-image-card";
      card.dataset.templateId = item.id;
      const url = templateImageUrls.get(item.id) || "";
      const image = document.createElement("img");
      if (url) image.src = url;
      else image.classList.add("template-image-unavailable");
      image.alt = item.name + (url ? " reference" : " preview unavailable");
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
      choose.textContent = "Select this image";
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
    const gallery = $("template-image-gallery");
    const { data, error } = await client.from("design_templates")
      .select("id,name,description,category,image_path,prompt_instructions")
      .eq("is_published", true).order("created_at", { ascending: false });
    if (error) {
      if (gallery) gallery.textContent = "Could not load templates. Refresh the page to retry.";
      console.error("Template gallery load failed:", error.message);
      return;
    }
    templates = data || [];
    const signedEntries = await Promise.all(templates.map(async item => {
      try {
        const { data: signed, error: signedError } = await client.storage.from("templates").createSignedUrl(item.image_path, 3600);
        if (signedError || !signed?.signedUrl) return null;
        return [item.id, signed.signedUrl];
      } catch (signError) {
        console.warn("Could not sign template image:", signError);
        return null;
      }
    }));
    templateImageUrls = new Map(signedEntries.filter(Boolean));
    if (selectedTemplate && !templates.some(item => item.id === selectedTemplate.id)) selectedTemplate = null;
    renderTemplates();
  };

  const assistantInstructions = {
    claude: "Work as a careful senior engineer. First inspect the existing project and explain the relevant architecture and risks. Propose a concise implementation plan, then implement the requested changes. Preserve working behaviour, avoid unrelated rewrites, and run appropriate tests or checks. Report files changed, decisions made, test results and any remaining limitations.",
    cursor: "Act as the coding agent working inside this repository. Inspect the relevant files before editing, follow existing patterns and conventions, and make the requested changes directly. Keep the diff focused, avoid replacing working systems unnecessarily, run relevant tests and lint/type checks, and summarize the changes with exact file paths.",
    copilot: "Act as an experienced pair programmer. Use the surrounding code and repository conventions as the source of truth. Implement the requested behaviour with clear, maintainable code, handle errors and edge cases, and add or update tests where practical. Do not invent APIs or remove existing functionality. Explain the final changes and verification.",
    chatgpt: "Act as a senior software engineer and implementation partner. Review the project context before proposing code. Break the work into practical steps, identify assumptions, implement complete solutions rather than placeholders, and preserve existing functionality. Include error handling, security considerations and tests. Finish with a concise change summary and honest verification results."
  };

  const generate = async () => {
    const assistant = $("prompt-assistant").value;
    const assistantName = $("prompt-assistant").selectedOptions[0]?.textContent || assistant;
    const project = $("prompt-project").value.trim() || "My project";
    const type = $("prompt-type").value.trim() || "A software project";
    const stack = $("prompt-stack").value.trim() || "Inspect the repository to identify the stack.";
    const uploadedFile = uploadInput?.files?.[0]?.name || "";
    const defaultContext = uploadedFile
      ? "I uploaded " + uploadedFile + ". Inspect the project files and identify the current structure before making changes."
      : startingFromScratch
        ? "This is a new project. Propose a suitable structure and implementation approach before building it."
        : "Inspect the current codebase and describe the current implementation before changing it.";
    const current = $("prompt-current").value.trim() || defaultContext;
    const goal = $("prompt-goal").value.trim();
    const requirements = $("prompt-requirements").value.trim() || "Use sensible defaults and follow existing project conventions.";
    const constraints = $("prompt-constraints").value.trim() || "Preserve existing working features, authentication, data and visual identity. Avoid unrelated refactors.";
    const template = selectedTemplate;
    const selectedLook = styleChosen
      ? ($("look")?.selectedOptions?.[0]?.textContent || "Default style")
      : selectedTemplate ? "Reference image selected" : "Custom design brief";
    const detailLevel = $("prompt-detail")?.value || "detailed";
    const designDescriptionText = $("design-description")?.value.trim() || "";
    const designColors = $("design-colors")?.value.trim() || "";
    const designTypography = $("design-typography")?.value.trim() || "";
    const designLayout = $("design-layout")?.value.trim() || "";
    const designScreens = $("design-screens")?.value.trim() || "";
    let templateImageUrl = "";
    if (template) {
      const { data: signed, error: signedError } = await client.storage.from("templates").createSignedUrl(template.image_path, 3600);
      if (signedError || !signed?.signedUrl) {
        promptMessage("Could not create a secure link to the selected reference image. Please reselect it and try again.", "error");
        return;
      }
      templateImageUrl = signed.signedUrl;
    }
    const designBrief = [
      template
        ? "REFERENCE IMAGE DESIGN\nName: " + template.name + "\nCategory: " + template.category + "\nDescription: " + (template.description || "Use the uploaded visual reference.") + "\nTemporary reference image URL (valid for up to 60 minutes): " + templateImageUrl + "\nAttach this image to your assistant conversation so it can inspect the visual details.\nImplementation instructions:\n" + (template.prompt_instructions || "Study the reference image and reproduce its layout, hierarchy, spacing, responsive behaviour and visual style.")
        : styleChosen
          ? "SELECTED STYLE PRESET\n" + selectedLook + "\nUse the chosen visual direction consistently across responsive pages and components."
          : "CUSTOM DESIGN BRIEF\nUse the user's written design description, colors, typography, layout and screen requirements as the source of truth. Do not introduce an unrelated visual preset.",
      designDescriptionText ? "DESIGN DIRECTION\n" + designDescriptionText : "",
      designColors ? "COLOR PALETTE\n" + designColors : "",
      designTypography ? "TYPOGRAPHY\n" + designTypography : "",
      designLayout ? "LAYOUT APPROACH\n" + designLayout : "",
      designScreens ? "KEY SCREENS / PAGES\n" + designScreens : ""
    ].filter(Boolean).join("\n\n");
    const detailGuidance = {
      concise: "Keep the implementation focused. Include only the essential architecture, steps and acceptance checks; avoid unnecessary explanation.",
      detailed: "Explain the implementation plan, component responsibilities, data flow, edge cases, responsive behaviour and practical verification.",
      full: "Provide a complete implementation brief: inspect architecture, identify affected files, explain data models and API contracts, accessibility, responsive states, errors, security, migration needs, testing and deployment considerations. Implement all requested requirements without unrelated rewrites."
    };
    const prompt = [
      "PROJECT OVERVIEW\nProject: " + project + "\nType: " + type,
      "TARGET AI ASSISTANT\n" + assistantName + " — prepare the response and work style for this assistant.",
      "TECHNOLOGY STACK\n" + stack,
      "CURRENT STATE / PROBLEM\n" + current,
      "OBJECTIVE\n" + (goal || "Review the project and propose the highest-value next implementation step. Ask only if a required detail cannot be inferred safely."),
      "REQUIREMENTS AND ACCEPTANCE CRITERIA\n" + requirements,
      "DESIGN SYSTEM AND VISUAL FOUNDATION\n" + designBrief,
      "CONSTRAINTS AND PRESERVATION RULES\n" + constraints,
      "INTERACTIONS AND USER EXPERIENCE\nBuild the requested screens and ensure navigation, forms, loading states, empty states, validation, errors and success feedback work consistently. Make layouts responsive and accessible.",
      "LEVEL OF DETAIL\n" + detailGuidance[detailLevel],
      "WORKING RULES\n" + assistantInstructions[assistant],
      "Before finishing, verify the result with available tests or checks. Do not claim checks passed unless you actually ran them. List files changed, decisions made, test results and known limitations."
    ].join("\n\n");
    $("prompt-output").value = prompt;
    if ($("copy-prompt")) $("copy-prompt").disabled = false;
    const summary = $("prompt-included-summary");
    if (summary) {
      const summaryParts = [
        assistantName,
        type,
        project,
        stack,
        template ? "Reference: " + template.name : selectedLook,
        designScreens ? "Screens: " + designScreens : ""
      ].filter(Boolean);
      summary.textContent = "Included: " + summaryParts.join(" · ");
    }
    if ($("regenerate-prompt")) $("regenerate-prompt").disabled = false;
    highestUnlockedStep = 4;
    promptMessage("Prompt generated. Review or edit it, then copy it into " + assistantName + ".", "success");
    unlockAndShow(4);
  };

  refreshDesignMiniStep();
  showDesignMiniStep(1);
  const runPromptGeneration = () => generate().catch(error => {
    console.error("Prompt generation failed:", error);
    promptMessage("Could not generate the prompt. Please try again.", "error");
  });
  $("generate-prompt").addEventListener("click", runPromptGeneration);
  $("regenerate-prompt")?.addEventListener("click", runPromptGeneration);
  $("prompt-template")?.addEventListener("change", () => selectTemplate($("prompt-template").value));
  $("copy-prompt")?.addEventListener("click", async () => {
    const value = $("prompt-output").value;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      const copyButton = $("copy-prompt");
      if (copyButton) {
        const originalLabel = "Copy prompt";
        copyButton.textContent = "Copied!";
        window.setTimeout(() => { if (copyButton.isConnected) copyButton.textContent = originalLabel; }, 1800);
      }
      promptMessage("Copied! Your prompt is ready to paste into your AI assistant.", "success");
    } catch (_) {
      $("prompt-output").focus();
      $("prompt-output").select();
      promptMessage("Select and copy the generated prompt.", "info");
    }
  });
  $("workflow-start-over")?.addEventListener("click", () => {
    selectedTemplate = null;
    startingFromScratch = false;
    if (uploadInput) uploadInput.value = "";
    if ($("prompt-output")) $("prompt-output").value = "";
    if ($("copy-prompt")) $("copy-prompt").disabled = true;
    ["prompt-project","prompt-type","prompt-stack","prompt-current","prompt-goal","prompt-requirements","prompt-constraints",
      "design-description","design-colors","design-typography","design-screens"].forEach(id => {
      if ($(id)) $(id).value = "";
    });
    if ($("design-layout")) $("design-layout").value = "";
    if (designDescriptionCount) designDescriptionCount.textContent = "0 / 30";
    styleChosen = false;
    const look = $("look");
    if (look) look.value = "";
    if ($("prompt-template")) $("prompt-template").value = "";
    if ($("prompt-detail")) $("prompt-detail").value = "detailed";
    if ($("prompt-output")) $("prompt-output").value = "";
    if ($("prompt-included-summary")) $("prompt-included-summary").textContent = "Your project and design details will appear here.";
    if ($("copy-prompt")) $("copy-prompt").disabled = true;
    if ($("regenerate-prompt")) $("regenerate-prompt").disabled = true;
    if ($("workflow-start-from-scratch")) {
      $("workflow-start-from-scratch").textContent = "Start a new project from scratch";
      $("workflow-start-from-scratch").classList.remove("is-selected");
    }
    refreshProjectStep();
    activeDesignMiniStep = 1;
    highestDesignMiniStep = 1;
    refreshDesignMiniStep();
    showDesignMiniStep(1);
    highestUnlockedStep = 1;
    showStep(1);
  });

  const initializeAccount = async () => {
    try {
      const { data: sessionData } = await client.auth.getSession();
      // Refresh once so updated administrator claims are available after sign-in.
      if (sessionData?.session) await client.auth.refreshSession();
      const { data, error } = await client.auth.getUser();
      if (error) throw error;
      currentUser = data?.user || null;
      const accountLink = $("templates-account-link");
      const label = $("templates-user-label");
      if (currentUser && label) {
        const accountName = currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || currentUser.email || "My account";
        label.textContent = "Signed in";
        if (accountLink) {
          accountLink.title = currentUser.email || accountName;
          accountLink.setAttribute("aria-label", "Signed in as " + (currentUser.email || accountName));
        }
      } else if (label) {
        label.textContent = "Sign-in required";
      }
      if (currentUser?.app_metadata?.role === "admin") {
        $("template-admin-details").hidden = false;
        $("admin-template-manager").hidden = false;
      }
    } catch (error) {
      console.warn("Could not load Templates account identity:", error);
      const label = $("templates-user-label");
      if (label) label.textContent = "Account";
    }
    await loadTemplates();
  };

  $("admin-template-form")?.addEventListener("submit", async event => {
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

  refreshProjectStep();
  showStep(1);
  initializeAccount();
})();