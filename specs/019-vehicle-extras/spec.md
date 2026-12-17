# Vehicle Extras

## User story

After importing a vehicle, the user opens Extras to see which numbered parts it contains and turns each one on or off in the 3D viewport.

## Acceptance criteria

- List the extras with visible geometry on the current model in numeric order. Combine every mesh controlled by the same extra, including the `extra_ten` alias for 10.
- Turning an extra off hides every mesh in that group. Turning it back on restores those meshes. Other parts keep their visibility.
- The Outliner and Extras reflect the same scene state, including partially visible groups. Switching workspaces preserves the state, and changing models updates the list.
- Provide separate empty messages before import and for models with no extras. Native exports continue using their existing validation rules.
